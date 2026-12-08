/**
CELLA Frontend
Website and Mobile templates that can be used to communicate
with CELLA WMS APIs.
Copyright (C) 2023 KLOCEL <contact@klocel.com>

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
**/
import { Logo, StyledForm, WelcomeText, WrapperLogin } from '@components';
import {
    showError,
    showSuccess,
    getPasswordPolicy,
    passwordDifferencePercent,
    passwordContainsPersonalInfo,
    passwordHasSimplePattern,
    passwordMeetsComplexity
} from '@helpers';
import { useEffect, useMemo, useState } from 'react';
import { Button, Form, Input, Space } from 'antd';
import { PasswordRulesReminder } from './PasswordRulesReminder';
import { useAuth } from 'context/AuthContext';
import {
    ChangeWarehouseWorkerPasswordMutation,
    ChangeWarehouseWorkerPasswordMutationVariables,
    GetMyInfoDocument,
    GetMyInfoQuery,
    useChangeWarehouseWorkerPasswordMutation
} from 'generated/graphql';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslationWithFallback as useTranslation } from '@helpers';
import { useRouter } from 'next/router';
import { useAppDispatch, useAppState } from 'context/AppContext';

export const ResetPasswordForm = () => {
    const { t } = useTranslation();
    const router = useRouter();
    const { graphqlRequestClient } = useAuth();
    const { user } = useAuth();
    const { configs, user: appUser } = useAppState();
    // From the cookies, which the server rendering this page does not have: read once mounted, or a
    // direct load of the page would not hydrate (React errors 418 / 425).
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);
    // Set once the password is changed, to the mode the form was in: the refreshed user has no reset
    // pending any more, which would otherwise turn the form into a voluntary change while the
    // application opens.
    const [modeOnSuccess, setModeOnSuccess] = useState<{ voluntary: boolean }>();
    // No reset pending: the "change my password" of the menu. The API then always requires the
    // current password, and the user may give up.
    const voluntaryChange = modeOnSuccess
        ? modeOnSuccess.voluntary
        : mounted && appUser?.resetPassword === false;
    const dispatch = useAppDispatch();
    const queryClient = useQueryClient();

    // Once the password is changed, `me` still says resetPassword: true in two places that
    // ProtectRoute reads on the next page: the react-query cache of GetMyInfo (it would send the
    // user straight back here) and the stored user (it differs from the fresh `me`, so the user
    // would be sent to /login). Both are refreshed, then the application opens.
    const enterApp = async () => {
        setModeOnSuccess({ voluntary: voluntaryChange });
        try {
            const myInfo: GetMyInfoQuery = await graphqlRequestClient.request(GetMyInfoDocument);
            if (myInfo?.me) {
                // same key as the generated useGetMyInfoQuery (no variables)
                queryClient.setQueryData(['GetMyInfo'], myInfo);
                // `me` is a union (WarehouseWorker | IntegratorUser): stored as ProtectRoute does
                dispatch({ type: 'SET_USER_INFO', user: myInfo.me as any });
            }
        } catch (error) {
            // ProtectRoute fetches `me` on its own: at worst the user goes through /login once
            console.log(error);
        }
        showSuccess(t('messages:success-password-reset'));
        router.push('/');
    };

    const configsParamsCodes = useMemo(() => getPasswordPolicy(configs), [configs]);

    // TEXTS TRANSLATION
    const resetPass = voluntaryChange ? t('menu:change-password') : t('actions:reset-password');
    const password = t('common:password');
    const oldPassword = t('common:old-password');
    const confirmPass = t('common:confirm-password');
    const submitButton = t('actions:submit');
    const errorMessagePassword = t('messages:error-message-empty-input');
    const errorWrongPassword = t('messages:error-message-wrong-password');
    const errorPasswordComplexity = t('messages:error-message-password-complexity');
    const errorWrongPasswordLength = t('messages:error-message-wrong-password-length', {
        nb: configsParamsCodes.passwordLength
    });
    const errorPasswordDifference = t('messages:error-message-password-difference', {
        nb: configsParamsCodes.passwordMinDifferencePercent
    });
    const errorPasswordPersonalInfo = t('messages:error-message-password-personal-info');
    // END TEXTS TRANSLATION
    const [form] = Form.useForm();

    const onFinish = (values: any) => {
        ChangeWarehouseWorkerPassword({
            id: user.user_id,
            password: values.password,
            password2: values.password2,
            oldPassword: values.oldPassword
        });
    };

    const ChangeWarehouseWorkerPassword = ({
        id,
        password,
        password2,
        oldPassword
    }: ChangeWarehouseWorkerPasswordMutationVariables) => {
        ChangePasswordMutate({ id, password, password2, oldPassword });
    };

    const { mutate: ChangePasswordMutate, isPending: changePasswordLoading } =
        useChangeWarehouseWorkerPasswordMutation<Error>(graphqlRequestClient, {
            onSuccess: (
                data: ChangeWarehouseWorkerPasswordMutation,
                _variables: ChangeWarehouseWorkerPasswordMutationVariables,
                _context: any
            ) => {
                // the API answers a refused change (e.g. "Password mismatch") with a
                // ChangePasswordFailure, not with an error
                if (data.changeWarehouseWorkerPassword.__typename !== 'ChangePasswordSuccess') {
                    showError(t('messages:error-password-reset'));
                    return;
                }
                enterApp();
            },
            onError: (err: any) => {
                // the policy refusals (PASSWORD-0001xx) are translated as errors:<code>; a code
                // without a translation would show as the raw key, the generic message is better
                const code = err?.response?.errors?.[0]?.extensions?.code;
                const translated = code ? t(`errors:${code}`) : undefined;
                showError(
                    translated && translated !== `errors:${code}`
                        ? translated
                        : t('messages:error-password-reset')
                );
            }
        });

    return (
        <div>
            <WrapperLogin className="login">
                <Logo />

                <WelcomeText>{resetPass}</WelcomeText>
                <StyledForm
                    form={form}
                    name="forgotPassword"
                    onFinish={onFinish}
                    autoComplete="off"
                    scrollToFirstError
                >
                    {voluntaryChange || configsParamsCodes.passwordMinDifferencePercent > 0 ? (
                        <Form.Item
                            name="oldPassword"
                            label={<label style={{ color: 'black' }}>{oldPassword}</label>}
                            rules={[
                                {
                                    required: true,
                                    message: errorMessagePassword
                                }
                            ]}
                        >
                            <Input.Password autoComplete="current-password" />
                        </Form.Item>
                    ) : (
                        <></>
                    )}

                    <Form.Item
                        name="password"
                        label={<label style={{ color: 'black' }}>{password}</label>}
                        extra={<PasswordRulesReminder />}
                        dependencies={['oldPassword']}
                        rules={[
                            {
                                required: true,
                                message: errorMessagePassword
                            },
                            ({ getFieldValue }) => ({
                                validator(_, value) {
                                    if (
                                        !value ||
                                        value.length >= configsParamsCodes.passwordLength
                                    ) {
                                        return Promise.resolve();
                                    }
                                    return Promise.reject(new Error(errorWrongPasswordLength));
                                }
                            }),
                            ({ getFieldValue }) => ({
                                validator(_, value) {
                                    if (
                                        !value ||
                                        passwordMeetsComplexity(value, configsParamsCodes)
                                    ) {
                                        return Promise.resolve();
                                    }
                                    return Promise.reject(new Error(errorPasswordComplexity));
                                }
                            }),
                            ({ getFieldValue }) => ({
                                validator(_, value) {
                                    if (configsParamsCodes.passwordMinDifferencePercent <= 0) {
                                        return Promise.resolve();
                                    }
                                    const previousPassword = getFieldValue('oldPassword');
                                    if (
                                        !value ||
                                        !previousPassword ||
                                        passwordDifferencePercent(previousPassword, value) >=
                                            configsParamsCodes.passwordMinDifferencePercent
                                    ) {
                                        return Promise.resolve();
                                    }
                                    return Promise.reject(new Error(errorPasswordDifference));
                                }
                            }),
                            ({ getFieldValue }) => ({
                                validator(_, value) {
                                    if (!configsParamsCodes.passwordCheckPersonalInfo || !value) {
                                        return Promise.resolve();
                                    }
                                    if (
                                        passwordContainsPersonalInfo(value, [
                                            user?.username,
                                            user?.email?.split('@')[0]
                                        ]) ||
                                        passwordHasSimplePattern(value)
                                    ) {
                                        return Promise.reject(new Error(errorPasswordPersonalInfo));
                                    }
                                    return Promise.resolve();
                                }
                            })
                        ]}
                        hasFeedback
                    >
                        <Input.Password autoComplete="new-password" />
                    </Form.Item>

                    <Form.Item
                        name="password2"
                        label={<label style={{ color: 'black' }}>{confirmPass}</label>}
                        dependencies={['password']}
                        hasFeedback
                        rules={[
                            {
                                required: true,
                                message: errorMessagePassword
                            },
                            ({ getFieldValue }) => ({
                                validator(_, value) {
                                    if (!value || getFieldValue('password') === value) {
                                        return Promise.resolve();
                                    }
                                    return Promise.reject(new Error(errorWrongPassword));
                                }
                            })
                        ]}
                    >
                        <Input.Password autoComplete="new-password" />
                    </Form.Item>

                    <Form.Item>
                        <Space>
                            <Button
                                type="primary"
                                loading={changePasswordLoading || !!modeOnSuccess}
                                htmlType="submit"
                            >
                                {submitButton}
                            </Button>
                            {voluntaryChange ? (
                                <Button onClick={() => router.push('/')}>
                                    {t('actions:cancel')}
                                </Button>
                            ) : (
                                <></>
                            )}
                        </Space>
                    </Form.Item>
                </StyledForm>
            </WrapperLogin>
        </div>
    );
};
