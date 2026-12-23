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
import { WrapperForm, ContentSpin } from '@components';
import { findCodeByScopeAndValue, showError, showSuccess } from '@helpers';
import { useTranslationWithFallback as useTranslation } from '@helpers';
import { useEffect, useMemo } from 'react';
import parametersJson from '../../../../../common/parameters.json';
import { Modal } from 'antd';
import configsJson from '../../../../../common/configs.json';
import { useAppDispatch, useAppState } from 'context/AppContext';

export interface IHandlingUnitOutboundChecksProps {
    dataToCheck: any;
}

// Status / type codes are warehouse configs and parameters (scopes handling_unit_outbound_status
// and handling_unit_type), resolved by their semantic value; common/*.json only provides the
// canonical defaults when a row is missing.
const codeOf = (items: any[] | undefined, scope: string, value: string, fallback: number) => {
    const code = parseInt(findCodeByScopeAndValue(items ?? [], scope, value), 10);
    return Number.isNaN(code) ? fallback : code;
};

export const HandlingUnitOutboundChecks = ({ dataToCheck }: IHandlingUnitOutboundChecksProps) => {
    const { t } = useTranslation();
    const state = useAppState();
    const dispatch = useAppDispatch();
    const { configs, parameters } = state;

    const {
        processName,
        stepNumber,
        scannedInfo: { scannedInfo, setScannedInfo },
        handlingUnitOutboundInfos,
        setResetForm
    } = dataToCheck;

    const storedObject = state[processName] || {};

    const huoStatus = useMemo(
        () => ({
            cancelled: codeOf(
                configs,
                'handling_unit_outbound_status',
                'Cancelled',
                configsJson.HANDLING_UNIT_OUTBOUND_STATUS_CANCELLED
            ),
            toBeLoaded: codeOf(
                configs,
                'handling_unit_outbound_status',
                'To be loaded',
                configsJson.HANDLING_UNIT_OUTBOUND_STATUS_TO_BE_LOADED
            ),
            loaded: codeOf(
                configs,
                'handling_unit_outbound_status',
                'Loaded',
                configsJson.HANDLING_UNIT_OUTBOUND_STATUS_LOADED
            )
        }),
        [configs]
    );
    const palletHuType = useMemo(
        () =>
            codeOf(
                parameters,
                'handling_unit_type',
                'Pallet',
                parametersJson.HANDLING_UNIT_TYPE_PALLET
            ),
        [parameters]
    );

    // Refuse the scan: message, then the form is reset for the next scan
    const reject = (messageKey: string) => {
        showError(t(messageKey));
        setResetForm(true);
        setScannedInfo(undefined);
    };

    useEffect(() => {
        if (scannedInfo && handlingUnitOutboundInfos) {
            const box = handlingUnitOutboundInfos.handlingUnitOutbounds?.results?.[0];
            const load = storedObject.step10?.data?.load;
            if (!box) {
                // Support/Box does not exist
                reject('messages:no-support');
            } else if (box.status == huoStatus.cancelled) {
                // A cancelled box is refused first: when it was cancelled before being prepared
                // its handling unit is deleted (handlingUnit is null), and its status (2000) is
                // beyond "to be loaded", so no other check below may describe it (ticket #37910)
                reject('messages:box-cancelled');
            } else if (
                // Support/Box is consistent with Load
                box.handlingUnit?.type != palletHuType &&
                box.carrierShippingMode?.toBePalletized == true
            ) {
                reject('messages:wait-support');
            } else if (
                // Support/Box is a children
                box.handlingUnit?.parentHandlingUnitId != null
            ) {
                reject('messages:support-box-children');
            } else if (
                // Support/Box loaded on this load: offer to unload it
                box.status == huoStatus.loaded &&
                box.loadId == load?.id
            ) {
                const onFinish = async () => {
                    const res = await fetch(`/api/preparation-management/validateUnload/`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            box,
                            load
                        })
                    });

                    const { response } = res.ok ? await res.json() : { response: undefined };
                    if (res.ok && response?.updatedLoad) {
                        showSuccess(t('messages:unload-success'));
                        dispatch({
                            type: 'UPDATE_BY_STEP',
                            processName,
                            stepName: 'step10',
                            object: {
                                ...storedObject.step10,
                                data: {
                                    ...storedObject.step10.data,
                                    load: {
                                        ...storedObject.step10.data.load,
                                        numberHuLoaded: response.updatedLoad.numberHuLoaded,
                                        weight: response.updatedLoad.weight,
                                        status: response.updatedLoad.status
                                    }
                                }
                            }
                        });
                        setResetForm(true);
                        setScannedInfo(null);
                    } else {
                        showError(t('messages:load-failed'));
                    }
                };
                const onBack = () => {
                    setResetForm(true);
                    setScannedInfo(null);
                };
                Modal.confirm({
                    title: (
                        <span style={{ fontSize: '14px' }}>
                            {t('messages:message-unload', {
                                name: box.name
                            })}
                        </span>
                    ),
                    onOk: () => {
                        onFinish();
                    },
                    onCancel: () => {
                        onBack();
                    },
                    okText: t('messages:confirm'),
                    cancelText: t('messages:cancel'),
                    bodyStyle: { fontSize: '2px' }
                });
            } else if (
                // Support/Box is to be loaded
                box.status == huoStatus.toBeLoaded
            ) {
                if (
                    // Check HU carrier vs load carrier
                    box.carrierShippingMode?.carrier?.id !== load?.carrierId
                ) {
                    reject('messages:incorrect-hu-carrier');
                } else {
                    // Save handling unit outbound and move to the final check step
                    const data: { [label: string]: any } = {};
                    data['handlingUnitOutbound'] = box;
                    const nextStep = 30;
                    dispatch({
                        type: 'UPDATE_BY_STEP',
                        processName,
                        stepName: `step${stepNumber}`,
                        object: {
                            ...storedObject[`step${stepNumber}`],
                            data,
                            nextStep
                        },
                        customFields: [{ key: 'currentStep', value: stepNumber }]
                    });
                }
            } else if (
                // Support/Box status is < to be loaded
                box.status < huoStatus.toBeLoaded
            ) {
                reject('messages:box-not-ready');
            } else {
                // Support/Box status is > to be loaded (loaded elsewhere, dispatched, ...)
                reject('messages:box-dispatched');
            }
        }
    }, [handlingUnitOutboundInfos]);

    return (
        <WrapperForm>
            {scannedInfo && !handlingUnitOutboundInfos ? <ContentSpin /> : <></>}
        </WrapperForm>
    );
};
