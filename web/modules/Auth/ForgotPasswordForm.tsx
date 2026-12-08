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
import { UserOutlined } from '@ant-design/icons';
import { Logo, StyledForm, WelcomeText, WrapperLogin, LinkButton } from '@components';
import { showError } from '@helpers';
import { Alert, Button, Form, Input } from 'antd';
import { useAuth } from 'context/AuthContext';
import { gql } from 'graphql-request';
import useTranslation from 'next-translate/useTranslation';
import { useState } from 'react';

// Shown before the login: the DB translations are not loaded yet, so the labels come from the
// static catalog (locales/<locale>/global.json). That catalog belongs to each customer repo (the
// overload pull never touches it): every label has an English default for a catalog without it.
const DEFAULTS: { [key: string]: string } = {
    'forgot-password': 'Forgot password?',
    'forgot-password-intro':
        'Enter your username: if your account has an email address, a link to choose a new password will be sent to it.',
    'send-link': 'Send me a link',
    'reset-link-sent':
        'If this account has an email address, a link valid for one hour has been sent to it. Otherwise, please contact an administrator to reset your password.',
    'back-to-login': 'Back to login',
    username: 'Username',
    'error-message-empty-input': 'This field must not be empty',
    'error-login': 'Login error'
};

const FORGOT_PASSWORD = gql`
    mutation ($username: String!, $warehouseId: ID!) {
        forgotWarehouseWorkerPassword(username: $username, warehouseId: $warehouseId) {
            message
        }
    }
`;

// Forgotten password: the API emails a single-use link to the account's address, which opens a
// page served by the API to choose a new password. Its answer is the same whatever the username,
// so the screen shows one message: an account without an email address asks an administrator.
export const ForgotPasswordForm = () => {
    const { t } = useTranslation('global');
    const { graphqlRequestClient } = useAuth();
    const [form] = Form.useForm();
    const [sent, setSent] = useState(false);
    const [loading, setLoading] = useState(false);

    const label = (key: string) => t(key, {}, { default: DEFAULTS[key] ?? key });

    const requestLink = async ({ username }: any) => {
        setLoading(true);
        try {
            await graphqlRequestClient.request(FORGOT_PASSWORD, {
                username,
                warehouseId: process.env.NEXT_PUBLIC_WAREHOUSE_ID
            });
            setSent(true);
        } catch (error: any) {
            // not the transport's own message, which quotes the whole request
            showError(error?.response?.errors?.[0]?.message ?? label('error-login'));
        }
        setLoading(false);
    };

    const required = [{ required: true, message: label('error-message-empty-input') }];

    return (
        <div>
            <WrapperLogin className="login">
                <Logo width={130} />
                <WelcomeText>{label('forgot-password')}</WelcomeText>
                <StyledForm
                    form={form}
                    name="forgotPassword"
                    onFinish={requestLink}
                    autoComplete="off"
                    scrollToFirstError
                >
                    <p>{label('forgot-password-intro')}</p>
                    <Form.Item name="username" rules={required}>
                        <Input prefix={<UserOutlined />} placeholder={label('username')} />
                    </Form.Item>
                    {sent ? (
                        <Alert
                            type="info"
                            showIcon
                            message={label('reset-link-sent')}
                            style={{ marginBottom: 16 }}
                        />
                    ) : (
                        <></>
                    )}
                    <Form.Item>
                        <Button type="primary" htmlType="submit" loading={loading}>
                            {label('send-link')}
                        </Button>
                    </Form.Item>
                    <LinkButton title={label('back-to-login')} path="/login" type="link" />
                </StyledForm>
            </WrapperLogin>
        </div>
    );
};
