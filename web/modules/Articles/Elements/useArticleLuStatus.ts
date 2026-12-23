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
import {
    findCodeByScopeAndValue,
    showError,
    showInfo,
    showSuccess,
    useTranslationWithFallback as useTranslation
} from '@helpers';
import { Modal } from 'antd';
import { useAppState } from 'context/AppContext';
import { useAuth } from 'context/AuthContext';
import { gql } from 'graphql-request';
import { useState } from 'react';
import { askToReestimateDeliveries } from '../../../helpers/utils/reestimateDeliveries';
import configs from '../../../../common/configs.json';

export type PackagingStatusTarget = {
    id: string;
    articleId?: string | null;
};

/**
 * Closes ("Closed" / « Terminé ») and reopens ("In progress") a packaging (article_lu).
 *
 * A closed packaging is left out of the cubing: the standard custom_cubing only builds its
 * content configs from the packagings that are not closed (ticket 37771), and an article whose
 * packagings are all closed puts its delivery in estimation error. Closing is therefore a status
 * change, not a deletion: the packaging, its barcodes and its history stay, and the deliveries
 * already packed with it keep their contents.
 *
 * The API has no softDeleteArticleLu, so both directions go through updateArticleLu(status). The
 * status codes are read from the DB configs (scope article_lu_status); common/configs.json is only
 * the fallback for a warehouse that would lack the rows.
 *
 * After a successful change the user is offered to re-pack the estimated deliveries of the
 * article, as the bulk edit of packagings already does: their result was computed with the
 * previous set of packagings.
 *
 * @param onUpdated called after a successful change, to reload the screen.
 */
export const useArticleLuStatus = (onUpdated?: () => void) => {
    const { t } = useTranslation();
    const { configs: dbConfigs } = useAppState();
    const { graphqlRequestClient } = useAuth();
    const [isUpdating, setIsUpdating] = useState(false);

    const code = (value: string, fallback: number) => {
        const raw = findCodeByScopeAndValue(dbConfigs ?? [], 'article_lu_status', value);
        const parsed = raw != null ? parseInt(String(raw), 10) : NaN;
        return Number.isNaN(parsed) ? fallback : parsed;
    };
    const closedStatus = code('closed', configs.ARTICLE_LU_STATUS_CLOSED);
    const inProgressStatus = code('in progress', configs.ARTICLE_LU_STATUS_IN_PROGRESS);

    // `status` arrives as a number from the lists and the detail, but compare loosely enough
    // that a string code (a flattened row, a query param) is read the same way.
    const isClosed = (status: any) =>
        status !== null && status !== undefined && Number(status) === closedStatus;

    const updateStatus = async (target: PackagingStatusTarget, closing: boolean) => {
        const mutation = gql`
            mutation updateArticleLuStatus($id: String!, $input: UpdateArticleLuInput!) {
                updateArticleLu(id: $id, input: $input) {
                    id
                    status
                    articleId
                }
            }
        `;
        setIsUpdating(true);
        showInfo(t(closing ? 'messages:info-disabling-wip' : 'messages:info-enabling-wip'));
        let articleId = target.articleId;
        try {
            const result: any = await graphqlRequestClient.request(mutation, {
                id: target.id,
                input: { status: closing ? closedStatus : inProgressStatus }
            });
            if (!result?.updateArticleLu?.id) {
                showError(
                    t(closing ? 'messages:error-disabling-element' : 'messages:error-enabling-data')
                );
                return;
            }
            articleId = articleId ?? result.updateArticleLu.articleId;
            showSuccess(t(closing ? 'messages:success-disabled' : 'messages:success-enabled'));
        } catch (error) {
            showError(
                t(closing ? 'messages:error-disabling-element' : 'messages:error-enabling-data')
            );
            return;
        } finally {
            setIsUpdating(false);
        }
        onUpdated?.();
        // Outside the try on purpose: the status was saved, a failure to offer the follow-up must
        // not be reported as a failed update.
        try {
            await askToReestimateDeliveries({
                graphqlRequestClient,
                configs: dbConfigs ?? [],
                t,
                articleIds: [articleId]
            });
        } catch (error) {
            // see above
        }
    };

    const confirmStatusChange = (target: PackagingStatusTarget, closing: boolean) => () =>
        Modal.confirm({
            title: t(closing ? 'messages:disable-confirm' : 'messages:enable-confirm'),
            onOk: () => updateStatus(target, closing),
            okText: t('messages:confirm'),
            cancelText: t('messages:cancel')
        });

    return {
        closedStatus,
        inProgressStatus,
        isClosed,
        isUpdating,
        confirmClose: (target: PackagingStatusTarget) => confirmStatusChange(target, true),
        confirmReopen: (target: PackagingStatusTarget) => confirmStatusChange(target, false)
    };
};
