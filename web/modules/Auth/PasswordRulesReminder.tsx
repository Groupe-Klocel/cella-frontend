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
import { useMemo } from 'react';
import { getPasswordPolicy, useTranslationWithFallback as useTranslation } from '@helpers';
import { useAppState } from 'context/AppContext';

// The password rules in force in the warehouse (security configs), listed under a new password
// field so that they are known before the API refuses the password. Only the active rules are
// listed, with the labels of the Security screen.
// newAccount: the account has no previous password yet, so the rules that compare with previous
// passwords (minimum difference, history) do not apply and are left out.
export const PasswordRulesReminder = ({ newAccount = false }: { newAccount?: boolean }) => {
    const { t } = useTranslation();
    const { configs } = useAppState();

    const rules = useMemo(() => {
        const policy = getPasswordPolicy(configs);
        const list = [`${t('d:password-min-length')}: ${policy.passwordLength}`];
        if (policy.passwordRequireUppercase) list.push(t('d:password-require-uppercase'));
        if (policy.passwordRequireLowercase) list.push(t('d:password-require-lowercase'));
        if (policy.passwordRequireNumber) list.push(t('d:password-require-number'));
        if (policy.passwordRequireSpecialChar) list.push(t('d:password-require-special-char'));
        if (!newAccount && policy.passwordMinDifferencePercent > 0) {
            list.push(
                `${t('d:password-min-difference-percent')}: ${policy.passwordMinDifferencePercent} %`
            );
        }
        if (!newAccount && policy.passwordHistoryCount > 0) {
            list.push(`${t('d:password-history-count')}: ${policy.passwordHistoryCount}`);
        }
        if (policy.passwordCheckPersonalInfo) list.push(t('d:password-check-personal-info'));
        return list;
    }, [configs, t, newAccount]);

    return (
        <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 12 }}>
            {rules.map((rule) => (
                <li key={rule}>{rule}</li>
            ))}
        </ul>
    );
};
