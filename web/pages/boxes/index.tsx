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
    BarcodeOutlined,
    DeleteOutlined,
    EditTwoTone,
    EyeTwoTone,
    LockTwoTone
} from '@ant-design/icons';
import { AppHead, LinkButton, NumberOfPrintsModalV2 } from '@components';
import { META_DEFAULTS, formatDividedValue, getModesFromPermissions, pathParams } from '@helpers';
import { Button, Modal, Space } from 'antd';
import MainLayout from 'components/layouts/MainLayout';
import { ModeEnum } from 'generated/graphql';
import { HandlingUnitOutboundModelV2 as model } from '@helpers';
import { ActionButtons, HeaderData, ListComponent } from 'modules/Crud/ListComponentV2';
import { boxesRoutes as itemRoutes } from 'modules/Boxes/Static/boxesRoutes';
import { useTranslationWithFallback as useTranslation } from '@helpers';
import { useRouter } from 'next/router';
import { FC, useState } from 'react';
import 'moment/min/locales';
import { useAppState } from 'context/AppContext';
import configs from '../../../common/configs.json';
import { cancelHuoDeliveryStatus as statusForCancelation } from '@helpers';
import { BoxesManualAllocationModal } from 'modules/Deliveries/Forms/BoxesManualAllocationModal';

type PageComponent = FC & { layout: typeof MainLayout };

const BoxesPage: PageComponent = () => {
    const { permissions } = useAppState();
    const { t } = useTranslation();
    const router = useRouter();
    const modes = getModesFromPermissions(permissions, model.tableName);
    const rootPath = itemRoutes[itemRoutes.length - 1].path;
    const [idToDelete, setIdToDelete] = useState<string | undefined>();
    const [idToDisable, setIdToDisable] = useState<string | undefined>();
    const [showNumberOfPrintsModal, setShowNumberOfPrintsModal] = useState(false);
    const [idsToPrint, setIdsToPrint] = useState<string[]>();
    const [referenceToPrint, setReferenceToPrint] = useState<string>();
    const [selectedRows, setSelectedRows] = useState<any[]>([]);
    const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
    const [showBoxesManualAllocationModal, setShowBoxesManualAllocationModal] = useState(false);
    const [loading, setLoading] = useState(false);
    const [refetch, setRefetch] = useState<boolean>(false);
    const [commonStatus, setCommonStatus] = useState<boolean | undefined>(undefined);

    const headerData: HeaderData = {
        title: t('common:boxes'),
        routes: itemRoutes,
        actionsComponent: undefined
    };

    const hasSelected = selectedRowKeys.length > 0;

    const onSelectChange = (newSelectedRowKeys: React.Key[], newSelectedRows: any) => {
        setSelectedRowKeys(newSelectedRowKeys);
        setSelectedRows(newSelectedRows);
        const allSameStatus = newSelectedRows.every(
            (item: any) => item.status < configs.HANDLING_UNIT_OUTBOUND_STATUS_STARTED
        );
        setCommonStatus(allSameStatus);
    };

    const rowSelection = {
        selectedRowKeys,
        onChange: onSelectChange,
        getCheckboxProps: (record: any) => ({
            disabled:
                record.status == configs.HANDLING_UNIT_OUTBOUND_STATUS_CANCELLED ? true : false
        })
    };

    const resetSelection = () => {
        setSelectedRowKeys([]);
        setRefetch(!refetch);
    };

    const actionButtons: ActionButtons = {
        actionsComponent:
            modes.length > 0 && modes.includes(ModeEnum.Update) ? (
                <>
                    <>
                        <span className="selected-items-span" style={{ marginLeft: 16 }}>
                            {hasSelected
                                ? `${t('messages:selected-items-number', {
                                      number: selectedRowKeys.length
                                  })}`
                                : ''}
                        </span>
                        <span style={{ marginLeft: 16 }}>
                            <Button
                                type="primary"
                                onClick={() => {
                                    setShowNumberOfPrintsModal(true);
                                    setIdsToPrint(selectedRowKeys as string[]);
                                    setReferenceToPrint(
                                        selectedRows
                                            .map((row: any) => row.name)
                                            .filter(Boolean)
                                            .join(', ')
                                    );
                                }}
                                disabled={!hasSelected}
                            >
                                {t('actions:print')}
                            </Button>
                        </span>
                        <span style={{ marginLeft: 16 }}>
                            <Button
                                type="primary"
                                onClick={() => {
                                    setShowBoxesManualAllocationModal(true);
                                }}
                                disabled={!hasSelected || !commonStatus}
                                loading={loading}
                            >
                                {t('actions:manual-allocation')}
                            </Button>
                        </span>
                    </>
                </>
            ) : null
    };

    const confirmAction = (id: string | undefined, setId: any, action: 'delete' | 'disable') => {
        return () => {
            Modal.confirm({
                title: t('messages:action-confirm'),
                onOk: () => {
                    setId(id);
                },
                okText: t('messages:confirm'),
                cancelText: t('messages:cancel')
            });
        };
    };

    return (
        <>
            <AppHead title={headerData.title} />
            <ListComponent
                // A customer box is a handling unit outbound attached to a delivery (ticket
                // #37935): filtering on the handling unit's type hid every box detached from
                // its handling unit (`stock_coherence` does that to cancelled boxes before it
                // deletes their empty unit). Permanent filter: never saved nor shown as a tag.
                advancedFilters={[
                    { filter: [{ searchType: 'DIFFERENT', field: { deliveryId: null } }] }
                ]}
                headerData={headerData}
                dataModel={model}
                actionButtons={actionButtons}
                rowSelection={rowSelection}
                refetch={refetch}
                checkbox={true}
                triggerDelete={{ idToDelete, setIdToDelete }}
                triggerSoftDelete={{ idToDisable, setIdToDisable }}
                extraColumns={[
                    {
                        // stored in mm³ by the functions, shown in m³ (`displayDivisor` of the model)
                        title: 'd:volume',
                        key: 'volume',
                        render: (record: { volume?: number | null }) =>
                            typeof record.volume === 'number'
                                ? formatDividedValue(
                                      record.volume,
                                      model.fieldsInfo.volume,
                                      router.locale
                                  )
                                : ''
                    }
                ]}
                actionColumns={[
                    {
                        title: 'actions:actions',
                        key: 'actions',
                        render: (record: {
                            id: string;
                            name: string;
                            status: number;
                            deliveryId: string | null;
                        }) => (
                            <Space>
                                {modes.length > 0 && modes.includes(ModeEnum.Read) ? (
                                    <LinkButton
                                        icon={<EyeTwoTone />}
                                        path={pathParams(`${rootPath}/[id]`, record.id)}
                                    />
                                ) : (
                                    <></>
                                )}
                                {modes.length > 0 &&
                                modes.includes(ModeEnum.Update) &&
                                model.isEditable &&
                                record.status < configs.HANDLING_UNIT_OUTBOUND_STATUS_LOADED ? (
                                    <LinkButton
                                        icon={<EditTwoTone />}
                                        path={pathParams(`${rootPath}/edit/[id]`, record.id)}
                                    />
                                ) : (
                                    <></>
                                )}
                                {modes.length > 0 &&
                                modes.includes(ModeEnum.Delete) &&
                                model.isSoftDeletable &&
                                statusForCancelation.HUO.includes(record?.status) &&
                                record?.deliveryId !== null ? (
                                    <Button
                                        icon={<LockTwoTone twoToneColor="#ffbbaf" />}
                                        onClick={() =>
                                            confirmAction(record.id, setIdToDisable, 'disable')()
                                        }
                                    ></Button>
                                ) : (
                                    <></>
                                )}
                                {modes.length > 0 &&
                                modes.includes(ModeEnum.Delete) &&
                                model.isDeletable &&
                                record.status == configs.HANDLING_UNIT_OUTBOUND_STATUS_CREATED ? (
                                    <Button
                                        icon={<DeleteOutlined />}
                                        danger
                                        onClick={() =>
                                            confirmAction(record.id, setIdToDelete, 'delete')()
                                        }
                                    ></Button>
                                ) : (
                                    <></>
                                )}
                                {record?.status !==
                                configs.HANDLING_UNIT_OUTBOUND_STATUS_CANCELLED ? (
                                    <Button
                                        type="primary"
                                        ghost
                                        onClick={() => {
                                            setShowNumberOfPrintsModal(true);
                                            setIdsToPrint([record.id]);
                                            setReferenceToPrint(record.name);
                                        }}
                                        icon={<BarcodeOutlined />}
                                    />
                                ) : (
                                    <></>
                                )}
                            </Space>
                        )
                    }
                ]}
                routeDetailPage={`${rootPath}/:id`}
            />
            <NumberOfPrintsModalV2
                showModal={{
                    showNumberOfPrintsModal,
                    setShowNumberOfPrintsModal
                }}
                dataToPrint={{ boxes: idsToPrint }}
                documentName="K_OutboundHandlingUnitLabel"
                documentReference={referenceToPrint}
            />
            <BoxesManualAllocationModal
                showModal={{
                    showBoxesManualAllocationModal,
                    setShowBoxesManualAllocationModal
                }}
                selectedRowKeys={selectedRowKeys}
                resetSelection={resetSelection}
            />
        </>
    );
};

BoxesPage.layout = MainLayout;

export default BoxesPage;
