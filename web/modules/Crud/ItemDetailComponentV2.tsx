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
import { AppLink, ContentSpin, DetailsList, HeaderContent } from '@components';
import { Alert, Button, Layout, Space, Typography } from 'antd';
import dayjs from 'dayjs';
import { toDataUrl } from 'modules/CustomObjects/Elements/DocumentPreview';
import { formatDividedValue, useTranslationWithFallback as useTranslation } from '@helpers';
import { FC, useEffect, useMemo, useState } from 'react';
import styled from 'styled-components';
import {
    applyFieldRulesToModel,
    flatten,
    getLanguageCode,
    getModesFromPermissions,
    showError,
    showInfo,
    showSuccess,
    useDelete,
    useDetail,
    useFieldRules,
    useSoftDelete,
    useUpdate,
    setUTCDateTime
} from '@helpers';
import { ModelType } from 'models/ModelsV2';
import { useRouter } from 'next/router';
import { ModeEnum } from 'generated/graphql';
import { useAppState } from 'context/AppContext';
import { GroupItemDetailList } from './submodules/GroupItemDetailList';
import { useAuth } from 'context/AuthContext';
import { useAiContextStore } from 'context/CellaBotContext';
import { gql } from 'graphql-request';
import { useAppDispatch } from 'context/AppContext';
import { ReloadOutlined } from '@ant-design/icons';

const StyledPageContent = styled(Layout.Content)`
    padding: 15px 40px 15px 15px;
    margin: 0px 15px;
    position: relative;

    /* phone / narrow window (same 768px threshold as DetailsList and the page header): no 40px
       gutter for the floating reload button - it is inline there - and the whole width for the
       field tables */
    @media (max-width: 767px) {
        padding: 4px 12px 16px;
        margin: 0;
    }
`;

const WrapperStickyActions = styled.div`
    position: absolute;
    right: 0px;
    top: 50px;
    align-self: flex-end;

    @media (max-width: 767px) {
        position: static;
        display: flex;
        justify-content: flex-end;
        margin-bottom: 4px;
    }
`;

export type HeaderData = {
    title: string;
    routes: Array<any>;
    actionsComponent: any;
    onBackRoute?: string;
};
export interface ISingleItemProps {
    id: string | any;
    dataModel: ModelType;
    triggerDelete: any;
    triggerSoftDelete?: any;
    triggerCancel?: any;
    triggerReopen?: any;
    headerComponent?: any;
    extraDataComponent?: any;
    setData?: any;
    headerData?: HeaderData;
    refetch?: boolean;
    refetchSubList?: any;
    isCreateAMovement?: boolean;
    dataToCreateMovement?: any;
    setSuccessDeleteResult?: any;
    // Extra discriminants for the entity's <TABLE>_FIELD_RULES rule, merged as-is into the rule
    // context. The generic context (screen, model, user) is built by useFieldRules; this is how a
    // page adds its own (a direction, a carrier, …) without any plumbing here.
    fieldRulesContext?: Record<string, any>;
}

const ItemDetailComponent: FC<ISingleItemProps> = (props: ISingleItemProps) => {
    const { permissions, configs, parameters } = useAppState();
    const { t } = useTranslation();
    const router = useRouter();
    const filteredLanguage = getLanguageCode(router);
    const [displayedGrouping, setDisplayedGrouping] = useState<any>();
    const { graphqlRequestClient } = useAuth();
    const dispatchToReducer = useAppDispatch();
    // Define pageName to retrieve screen permissions
    const pageName = router.pathname.split('/').filter(Boolean)[0];
    const permissionTableName = 'wm_' + pageName;

    // Tell the AI assistant (CellaBot) which entity is on screen (deps are primitives, so the
    // shallow-merge patch is a no-op unless the viewed entity actually changes).
    const { patchAiContext } = useAiContextStore();
    useEffect(() => {
        patchAiContext({
            entityType: props.dataModel.tableName,
            entityId: props.id
        });
    }, [props.id, props.dataModel.tableName, patchAiContext]);

    // Fields the entity's <TABLE>_FIELD_RULES rule hides on the detail view (configured in /rules).
    // No wrapper component is needed here, unlike the add/edit form: everything below is derived on
    // every render, so a late-arriving rule simply re-derives.
    const { rules: fieldRules, isLoading: fieldRulesLoading } = useFieldRules(
        props.dataModel,
        'detail',
        { extraContext: props.fieldRulesContext }
    );
    const ruledModel = useMemo(
        () => applyFieldRulesToModel(props.dataModel, fieldRules, 'detail'),
        [props.dataModel, fieldRules]
    );

    // #region extract data from modelV2
    // NB: `detailFields` stays on the ORIGINAL model. It is the body of the detail query and the
    // return-field list of the cancel/reopen mutations — hiding a field must not change what is
    // fetched. Only `excludedDetailFields`, a post-fetch display filter, reads the ruled model.
    const detailFields = Object.keys(props.dataModel.fieldsInfo).filter(
        (key) => props.dataModel.fieldsInfo[key].isDetailRequested
    );

    const excludedDetailFields = Object.keys(ruledModel.fieldsInfo)
        .filter((key) => ruledModel.fieldsInfo[key].isExcludedFromDetail)
        .map((obj) => {
            if (obj.includes('{')) {
                obj = obj.replaceAll('{', '_').replaceAll('}', '');
            }
            return obj;
        });
    // fields whose time part must never be displayed (`dateOnly` flag carried by the model)
    const dateOnlyDetailFields = Object.keys(props.dataModel.fieldsInfo)
        .filter((key) => props.dataModel.fieldsInfo[key].dateOnly)
        .map((key) => key.replaceAll('{', '_').replaceAll('}', ''));

    // fields stored in a base unit and shown converted (`displayDivisor` carried by the model)
    const dividedDetailFields = Object.keys(props.dataModel.fieldsInfo)
        .filter((key) => props.dataModel.fieldsInfo[key].displayDivisor)
        .map((key) => ({
            name: key.replaceAll('{', '_').replaceAll('}', ''),
            fieldInfo: props.dataModel.fieldsInfo[key]
        }));

    // fields holding an attached document, displayed as a link (flag carried by the model)
    const documentLinkDetailFields = Object.keys(props.dataModel.fieldsInfo)
        .filter((key) => props.dataModel.fieldsInfo[key].documentLink)
        .map((key) => key.replaceAll('{', '_').replaceAll('}', ''));

    // Opens an attached document in a new tab. The value is a base64 data URI (or a bare base64 /
    // URL, see toDataUrl); browsers refuse top-level navigations to data: URLs, so the payload is
    // served through a short-lived blob URL.
    const openAttachedDocument = (src: string) => {
        try {
            const dataUrl = toDataUrl(src);
            if (!dataUrl.startsWith('data:')) {
                window.open(dataUrl, '_blank', 'noopener');
                return;
            }
            const header = dataUrl.substring(5, dataUrl.indexOf(','));
            const mime = header.split(';')[0] || 'application/octet-stream';
            const byteArray = Uint8Array.from(
                window.atob(dataUrl.substring(dataUrl.indexOf(',') + 1)),
                (char) => char.charCodeAt(0)
            );
            const url = URL.createObjectURL(new Blob([byteArray], { type: mime }));
            window.open(url, '_blank');
            setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch (error) {
            console.error('Error opening the attached document:', error);
            showError(t('messages:error-downloading-document'));
        }
    };
    const displayedLabels = Object.keys(props.dataModel.fieldsInfo)
        .filter((key) => props.dataModel.fieldsInfo[key].displayName !== null)
        .reduce((obj: any, key) => {
            let newKey = key;
            if (key.includes('{')) {
                newKey = key.replaceAll('{', '_').replaceAll('}', '');
            }
            obj[newKey] = props.dataModel.fieldsInfo[key].displayName;
            return obj;
        }, {});
    // extract id, name and link from props.dataModel.fieldsInfo where link is not null
    const linkFields = Object.keys(props.dataModel.fieldsInfo)
        .filter((key) => props.dataModel.fieldsInfo[key].link !== null)
        .map((key) => {
            const link = props.dataModel.fieldsInfo[key].link;
            const suffix = link?.substring(link?.lastIndexOf('/') + 1);
            if (suffix !== 'id') {
                return {
                    link,
                    name: key.replaceAll('{', '_').replaceAll('}', '')
                };
            } else {
                return [];
            }
        })
        .flat();

    // #region

    const [detailData, setDetailData] = useState<any>(null);
    const {
        isLoading,
        detail,
        reload: reloadData
    } = useDetail(props.id, props.dataModel.endpoints.detail, detailFields, filteredLanguage);

    const tmp_titles = Object.keys(props.dataModel.fieldsInfo)
        .filter((key) => props.dataModel.fieldsInfo[key].detailGroup !== null)
        .reduce((obj: any, key) => {
            obj[key] = props.dataModel.fieldsInfo[key].detailGroup;
            return obj;
        }, {});

    const displayedDetailsGroups: any[] = [];

    // #region split fields by groups
    const formatDisplayedGroup = Array.from(new Set(Object.values(tmp_titles)))
        .map((jsonString) => JSON.parse(jsonString as string))
        .sort((a, b) => a.position - b.position);

    formatDisplayedGroup.forEach((titleGroup: any) => {
        const displayedFieldGroups = Object.keys(tmp_titles).filter(
            (key) =>
                JSON.parse(props.dataModel.fieldsInfo[key].detailGroup as string).label ===
                titleGroup.label
        );

        const object = {
            title: titleGroup.label,
            field: displayedFieldGroups
        };
        displayedDetailsGroups.push(object);
    });

    const tmp_array: any = [];
    useEffect(() => {
        if (displayedDetailsGroups && detailData) {
            displayedDetailsGroups.forEach((group: any) => {
                displayedDetailsGroups.forEach((obj) => {
                    obj.field.forEach((field: string, index: number) => {
                        obj.field[index] = field.replaceAll('{', '_').replaceAll('}', '');
                    });
                });

                const groupedData = Object.keys(detailData)
                    .filter((key) => group.field.includes(key))
                    .reduce((obj: any, key: any) => {
                        obj[key] = detailData[key];
                        return obj;
                    }, {});

                const groupDataObject = {
                    title: group.title,
                    fields: groupedData
                };
                tmp_array.push(groupDataObject);
            });
            setDisplayedGrouping(tmp_array);
        }
    }, [detailData]);
    // #endregion

    useEffect(() => {
        console.log('reloadData');
        const timer = setTimeout(() => {
            reloadData();
        }, 200);
        return () => clearTimeout(timer);
    }, [props.refetch, router.locale]);

    useEffect(() => {
        if (detail?.data && detail?.data[props.dataModel.endpoints.detail]) {
            // Remove empty objects (e.g. extras) from detail?.data[props.dataModel.endpoints.detail]
            const detailObj = detail.data[props.dataModel.endpoints.detail];
            Object.keys(detailObj).forEach((key) => {
                if (
                    typeof detailObj[key] === 'object' &&
                    detailObj[key] !== null &&
                    Object.keys(detailObj[key]).length === 0
                ) {
                    delete detailObj[key];
                }
            });

            // `flatten` keeps only the last element of an array: a top-level list of plain values
            // (e.g. cubing tags `["FRAGILE", "FOOD"]`) is joined on the display copy instead, so
            // the detail shows every value. When the model gives the field a `param` / `config`
            // scope, the values are its codes and each one is shown with the label the forms
            // offer (translation in the screen's language, else the row's value, else the code).
            // `props.setData` still gets the raw record.
            const displayObj = { ...detailObj };
            Object.keys(displayObj).forEach((key) => {
                const value = displayObj[key];
                if (
                    Array.isArray(value) &&
                    value.length > 0 &&
                    value.every((element: any) => Object(element) !== element)
                ) {
                    const fieldInfo = props.dataModel.fieldsInfo[key];
                    const scopedRows = fieldInfo?.param
                        ? (parameters ?? []).filter((row: any) => row.scope === fieldInfo.param)
                        : fieldInfo?.config
                          ? (configs ?? []).filter((row: any) => row.scope === fieldInfo.config)
                          : [];
                    displayObj[key] = value
                        .map((element: any) => {
                            const row = scopedRows.find(
                                (item: any) => String(item.code) === String(element)
                            );
                            return row
                                ? (row.translation?.[filteredLanguage] ?? row.value ?? element)
                                : element;
                        })
                        .join(', ');
                }
            });
            let flattenedData = flatten(displayObj);

            if (props.setData) props.setData(flatten(detailObj));

            // a field flagged `dateOnly` in the model (see the model fieldsInfo) carries a date
            // whose time part is meaningless. Reducing the value to YYYY-MM-DD is enough: the
            // shared - and deliberately untouched - DetailsList then takes its `isStringDate`
            // branch and renders a plain date. The day MUST be the one the standard date+time
            // rendering shows: the API returns naive datetimes that are displayed shifted by the
            // browser offset (22:00 UTC already shows on the next day), so the day is derived from
            // the very same `setUTCDateTime` pipeline instead of from the raw string. Done on the
            // display copy only, so `props.setData` - used by the pages' extra components - still
            // gets the raw value.
            dateOnlyDetailFields.forEach((key) => {
                const value = flattenedData[key];
                if (typeof value === 'string' && !isNaN(new Date(value).getTime())) {
                    flattenedData[key] = dayjs(setUTCDateTime(value)).format('YYYY-MM-DD');
                }
            });
            // A field carrying `displayDivisor` in the model is stored in a base unit (a box volume
            // in mm³): the display copy shows it converted (m³); `props.setData` keeps the stored value
            dividedDetailFields.forEach(({ name, fieldInfo }) => {
                const value = flattenedData[name];
                if (typeof value === 'number') {
                    flattenedData[name] = formatDividedValue(value, fieldInfo, router.locale);
                }
            });
            // A field flagged `documentLink` in the model holds an attached document (base64 data
            // URI). The display copy gets a link opening it instead of the raw value, which the
            // shared DetailsList would otherwise blank out; `props.setData` (used by the pages'
            // extra components and print lists) still gets the raw value.
            documentLinkDetailFields.forEach((key) => {
                const value = flattenedData[key];
                if (typeof value === 'string' && value) {
                    flattenedData[key] = (
                        <Typography.Link onClick={() => openAttachedDocument(value)}>
                            {t('actions:view-document')}
                        </Typography.Link>
                    );
                }
            });
            // detect if linkfields.name is part of flattenedData keys and replace it if yes
            const keys = Object.keys(flattenedData); // get all the keys in flattenedData
            const linksList: Array<any> = [];
            for (const key of keys) {
                // loop through the keys
                const correspondingLinkObject = linkFields.find((item) => item.name === key); // find the object in linkFields with a name property equal to the key
                if (correspondingLinkObject) {
                    linksList.push(correspondingLinkObject);
                }
            }
            if (linksList.length > 0) {
                linksList.forEach((linkObject: any) => {
                    // if (Object.keys(linkObject).length !== 0) {
                    const suffix = linkObject?.link?.substring(
                        linkObject.link.lastIndexOf('/') + 1
                    );
                    //handle case where the suffix is at the end of a chain of characters
                    const recordKey = Object.keys(flattenedData).find((key) =>
                        key.endsWith(suffix!)
                    );
                    const link = `${linkObject?.link?.replace(`/${suffix}`, '')}/${
                        flattenedData[recordKey!]
                    }`;
                    // relative href: client-side navigation, next/link prefixes the locale itself
                    const completeLink = `/${link}`;
                    flattenedData[linkObject.name] = (
                        <AppLink href={completeLink}>{flattenedData[linkObject.name]}</AppLink>
                    );
                });
            }

            // Hide fields if there is any hidden selected.
            if (excludedDetailFields)
                flattenedData = Object.keys(flattenedData)
                    .filter(function (key) {
                        const isExcludedField = excludedDetailFields!.includes(key);
                        const isExtrasRelatedField =
                            excludedDetailFields!.includes('extras') && key.startsWith('extras_');
                        return (
                            !Array.isArray(flattenedData[key]) &&
                            !isExcludedField &&
                            !isExtrasRelatedField
                        );
                    })
                    .reduce((obj: any, key: any) => {
                        obj[key] = flattenedData[key];
                        return obj;
                    }, {});
            // Update parsed data
            setDetailData(flattenedData);
        }
        // `excludedDetailFields` is in the deps as a joined string (a fresh array on every render
        // would loop): the field rules resolve asynchronously, so a rule landing after the record
        // would otherwise never be applied.
    }, [detail.data, excludedDetailFields.join(',')]);

    useEffect(() => {
        if (detail.error && modes.includes(ModeEnum.Read)) {
            showError(t('messages:error-getting-data'));
        }
    }, [detail.error]);

    const modes = getModesFromPermissions(permissions, props.dataModel.tableName);

    // #retrieve path for redirection after delete:
    const pathAfterDelete = props?.headerData?.routes[props?.headerData?.routes.length - 2].path;
    // #region

    const createMovement = async (dataToCreateMovement: any) => {
        const executeFunctionQuery = gql`
            mutation executeFunction($functionName: String!, $event: JSON!) {
                executeFunction(functionName: $functionName, event: $event) {
                    status
                    output
                }
            }
        `;

        let executeFunctionVariables = {
            functionName: 'create_movements',
            event: {
                input: {
                    content: dataToCreateMovement.content,
                    type: 'delete',
                    lastTransactionId: deleteResult.transactionId
                }
            }
        };

        const executeFunctionResult = await graphqlRequestClient.request(
            executeFunctionQuery,
            executeFunctionVariables
        );
    };
    // #region DELETE MUTATION
    const {
        isLoading: deleteLoading,
        result: deleteResult,
        mutate: callDelete
    } = useDelete(props.dataModel.endpoints.delete);

    useEffect(() => {
        if (props.triggerDelete && props.triggerDelete.idToDelete) {
            const deletePermission = permissions?.find(
                (permission) =>
                    permission.table === permissionTableName &&
                    permission.mode.toUpperCase() === ModeEnum.Delete
            );
            if (!deletePermission) {
                console.warn(
                    `User does not have permission for ${router.pathname} (${t('errors:APP-000200')})`
                );
                showError(t('errors:APP-000200'));
            } else {
                callDelete(props.triggerDelete.idToDelete);
            }
        }
    }, [props.triggerDelete]);

    useEffect(() => {
        if (deleteLoading) {
            showInfo(t('messages:info-delete-wip'));
        }
    }, [deleteLoading]);

    useEffect(() => {
        props.triggerDelete.setIdToDelete(undefined);
        if (!(deleteResult && deleteResult.data)) return;

        if (deleteResult.success) {
            showSuccess(t('messages:success-deleted'));
            if (props.setSuccessDeleteResult) props.setSuccessDeleteResult(deleteResult);
            // Dispatch the delete action to the reducer
            if (
                props.dataModel.endpoints.detail === 'config' ||
                props.dataModel.endpoints.detail === 'parameter'
            ) {
                dispatchToReducer({
                    type: ('delete_' + props.dataModel.endpoints.list).toUpperCase(),
                    [props.dataModel.endpoints.detail]: { id: props.triggerDelete.idToDelete }
                });
            }
            router.push(`${pathAfterDelete}`);
            if (props.isCreateAMovement) {
                try {
                    createMovement(props.dataToCreateMovement);
                } catch (error) {
                    console.error('Error creating movement:', error);
                    showError(t('messages:error-creating-movement'));
                }
            }
        } else {
            showError(t('messages:error-deleting-data'));
        }
    }, [deleteResult]);
    // #endregion

    // #region SOFT DELETE MUTATION
    const {
        isLoading: softDeleteLoading,
        result: softDeleteResult,
        mutate: callSoftDelete
    } = useSoftDelete(props.dataModel.endpoints.delete!);

    useEffect(() => {
        if (props.triggerSoftDelete && props.triggerSoftDelete.idToDisable) {
            const softDeletePermission = permissions?.find(
                (permission) =>
                    permission.table === permissionTableName &&
                    permission.mode.toUpperCase() === ModeEnum.Update
            );
            if (!softDeletePermission) {
                console.warn(
                    `User does not have permission for ${router.pathname} (${t('errors:APP-000200')})`
                );
                showError(t('errors:APP-000200'));
            } else {
                callSoftDelete(props.triggerSoftDelete.idToDisable);
                props.triggerSoftDelete.setIdToDisable(undefined);
                props?.refetchSubList?.setRefetchSubList(true);
            }
        }
    }, [props.triggerSoftDelete]);

    useEffect(() => {
        if (softDeleteLoading) {
            showInfo(t('messages:info-disabling-wip'));
        }
    }, [softDeleteLoading]);

    useEffect(() => {
        if (!(softDeleteResult && softDeleteResult.data)) return;

        if (softDeleteResult.success) {
            showSuccess(t('messages:success-disabled'));
            reloadData();
        } else {
            showError(t('messages:error-disabling-element'));
        }
    }, [softDeleteResult]);
    // #endregion

    // #region CANCEL MUTATION
    const {
        isLoading: cancelLoading,
        result: cancelResult,
        mutate: callCancel
    } = useUpdate(props.dataModel.resolverName, props.dataModel.endpoints.update, detailFields);

    useEffect(() => {
        if (props.triggerCancel && props.triggerCancel.cancelInfo) {
            callCancel({
                id: props.triggerCancel.cancelInfo.id,
                input: { status: props.triggerCancel.cancelInfo.status }
            });
            props.triggerCancel.setCancelInfo(undefined);
        }
    }, [props.triggerCancel]);

    useEffect(() => {
        if (cancelLoading) {
            showInfo(t('messages:info-canceling-wip'));
        }
    }, [cancelLoading]);

    useEffect(() => {
        if (!(cancelResult && cancelResult.data)) return;

        if (cancelResult.success) {
            showSuccess(t('messages:success-canceled'));
            reloadData();
        } else {
            showError(t('messages:error-canceling-data'));
        }
    }, [cancelResult]);

    // #endregion

    //#region REOPEN MUTATION
    const {
        isLoading: reopenLoading,
        result: reopenResult,
        mutate: callReopen
    } = useUpdate(props.dataModel.resolverName, props.dataModel.endpoints.update, detailFields);

    useEffect(() => {
        if (props.triggerReopen && props.triggerReopen.reopenInfo) {
            const softDeletePermission = permissions?.find(
                (permission) =>
                    permission.table === permissionTableName &&
                    permission.mode.toUpperCase() === ModeEnum.Update
            );
            if (!softDeletePermission) {
                console.warn(
                    `User does not have permission for ${router.pathname} (${t('errors:APP-000200')})`
                );
                showError(t('errors:APP-000200'));
            } else {
                callReopen({
                    id: props.triggerReopen.reopenInfo.id,
                    input: { status: props.triggerReopen.reopenInfo.status }
                });
                props.triggerReopen.setReopenInfo(undefined);
            }
        }
    }, [props.triggerReopen]);

    useEffect(() => {
        if (reopenLoading) {
            showInfo(t('messages:info-enabling-wip'));
        }
    }, [reopenLoading]);

    useEffect(() => {
        if (!(reopenResult && reopenResult.data)) return;

        if (reopenResult.success) {
            showSuccess(t('messages:success-enabled'));
            reloadData();
        } else {
            showError(t('messages:error-enabling-data'));
        }
    }, [reopenResult]);
    //#endregion

    return (
        <>
            {permissions ? (
                !modes.includes(ModeEnum.Read) ? (
                    <>
                        <Alert
                            message={t('messages:error')}
                            description={t('errors:APP-000200')}
                            type="error"
                            showIcon
                        />
                    </>
                ) : (
                    <>
                        {props.headerData ? (
                            <HeaderContent
                                title={props.headerData.title}
                                routes={props.headerData.routes}
                                onBack={
                                    props.headerData.onBackRoute
                                        ? () => router.push(props.headerData!.onBackRoute!)
                                        : () => router.back()
                                }
                                actionsRight={
                                    <Space>
                                        {props.headerData.actionsComponent != null ? (
                                            props.headerData.actionsComponent
                                        ) : (
                                            <></>
                                        )}
                                    </Space>
                                }
                            />
                        ) : (
                            <></>
                        )}

                        <StyledPageContent>
                            {/* fieldRulesLoading keeps a configured field from flashing in before it
                                is hidden. It is false from the first render for an entity the boot
                                registry says has no rule — but note it does gate EVERY detail screen
                                for a user whose registry could not be read (`fieldRuleNames: null`
                                means unknown, so the hook tries once per entity). That costs nothing
                                in practice: the rule call runs in parallel with the record fetch,
                                which is the slower of the two, and its outcome is then cached. */}
                            {!isLoading && !detail?.isLoading && !fieldRulesLoading ? (
                                detailData ? (
                                    <>
                                        <WrapperStickyActions>
                                            <Space direction="vertical">
                                                <Button
                                                    icon={<ReloadOutlined />}
                                                    onClick={() => {
                                                        reloadData();
                                                    }}
                                                />
                                            </Space>
                                        </WrapperStickyActions>
                                        {displayedDetailsGroups.length > 0 && displayedGrouping ? (
                                            <GroupItemDetailList
                                                displayedFieldGroup={displayedGrouping}
                                                displayedLabels={displayedLabels}
                                            />
                                        ) : (
                                            <DetailsList
                                                details={detailData}
                                                displayedLabels={displayedLabels}
                                            />
                                        )}

                                        {props.extraDataComponent ? (
                                            props.extraDataComponent
                                        ) : (
                                            <></>
                                        )}
                                    </>
                                ) : (
                                    <Typography>Content Does not exist</Typography>
                                )
                            ) : (
                                <ContentSpin />
                            )}
                        </StyledPageContent>
                    </>
                )
            ) : (
                <ContentSpin />
            )}
        </>
    );
};

ItemDetailComponent.displayName = 'ItemDetailComponent';

export { ItemDetailComponent };
