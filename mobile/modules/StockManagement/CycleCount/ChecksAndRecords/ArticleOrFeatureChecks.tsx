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
import { useRouter } from 'next/router';
import {
    showError,
    LsIsSecured,
    showSuccess,
    getLanguageCode,
    findCodeByScopeAndValue
} from '@helpers';
import { Modal } from 'antd';
import { useAuth } from 'context/AuthContext';
import { useAppState } from 'context/AppContext';
import { gql } from 'graphql-request';
import {
    isCycleCountLineStillOpen,
    createCycleCountError,
    searchByIdInCCMs,
    normalizeCcmFeatures
} from 'helpers/utils/crudFunctions/cycleCount';
import { useTranslationWithFallback as useTranslation } from '@helpers';
import { useEffect, useState } from 'react';
import configs from '../../../../../common/configs.json';

export interface IArticleOrFeatureChecksProps {
    dataToCheck: any;
}

export const ArticleOrFeatureChecks = ({ dataToCheck }: IArticleOrFeatureChecksProps) => {
    const { t } = useTranslation();
    const storage = LsIsSecured();
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const { graphqlRequestClient } = useAuth();
    const { configs: dbConfigs } = useAppState();
    const cycleCountStatus = (value: string) =>
        Number(findCodeByScopeAndValue(dbConfigs, 'cycle_count_status', value));
    const router = useRouter();
    const filteredLanguage = getLanguageCode(router);

    const {
        process,
        stepNumber,
        scannedInfo: { scannedInfo, setScannedInfo },
        trigger: { triggerRender, setTriggerRender },
        triggerAlternativeSubmit1,
        alternativeSubmitInput1,
        setResetForm
    } = dataToCheck;

    const storedObject = JSON.parse(storage.get(process) || '{}');
    // TYPED SAFE ALL
    //retrieve necessary values for CC specific checks
    const currentCycleCountId: string = storedObject.step10?.data?.cycleCount?.id;
    const currentCycleCountLineId: string = storedObject.step10?.data?.currentCycleCountLine?.id;
    const expectedArticleId: string = storedObject.step10?.data?.currentCycleCountLine?.articleId;
    const isHuToCreate: boolean = storedObject.step30?.data?.isHuToCreate;
    const isHuFromCCM: boolean = storedObject.step30?.data?.isHuFromCCM;
    const huToCreate: any = storedObject.step30?.data?.huToCreate?.name;
    const choosenHu = storedObject.step30?.data?.handlingUnit;

    // #region: retrieve ccms
    const [currentCCMovements, setCurrentCCMovements] = useState<any>();
    const [currentCcmsCreatedByCc, setCurrentCcmsCreatedByCc] = useState<any>();

    const [isOverwrittingModalVisible, setIsOverwrittingModalVisible] = useState(false);
    const getCCMs = async (): Promise<{ [key: string]: any } | undefined> => {
        if (scannedInfo) {
            const query = gql`
                query cycleCountMovements(
                    $filters: CycleCountMovementSearchFilters
                    $advancedFilters: [CycleCountMovementAdvancedSearchFilters!]
                    $itemsPerPage: Int
                    $language: String = "en"
                ) {
                    cycleCountMovements(
                        filters: $filters
                        itemsPerPage: $itemsPerPage
                        advancedFilters: $advancedFilters
                        language: $language
                    ) {
                        count
                        itemsPerPage
                        totalPages
                        results {
                            id
                            type
                            status
                            statusText
                            cycleCountId
                            cycleCountLineId
                            originalQuantity
                            originalQuantityPass1
                            quantityPass1
                            gapPass1
                            operatorPass1
                            originalQuantityPass2
                            quantityPass2
                            gapPass2
                            operatorPass2
                            originalQuantityPass3
                            quantityPass3
                            gapPass3
                            operatorPass3
                            articleId
                            articleNameStr
                            stockOwnerId
                            stockOwnerNameStr
                            locationId
                            locationNameStr
                            handlingUnitId
                            handlingUnitNameStr
                            parentHandlingUnitNameStr
                            handlingUnitContentId
                            contentStatus
                            handlingUnitContentFeatureId
                            createdByCycleCount
                            features
                        }
                    }
                }
            `;

            const variables = {
                filters: {
                    handlingUnitNameStr: huToCreate ? huToCreate.name : choosenHu.name,
                    cycleCountLineId: currentCycleCountLineId,
                    cycleCountId: currentCycleCountId
                },
                itemsPerPage: 1000,
                language: filteredLanguage
            };
            const ccMovementsInfos = await graphqlRequestClient.request(query, variables);
            return ccMovementsInfos;
        }
    };

    useEffect(() => {
        async function fetchData() {
            const result = await getCCMs();
            if (result) {
                setCurrentCCMovements(result.cycleCountMovements.results);
                setCurrentCcmsCreatedByCc(
                    result.cycleCountMovements.results?.filter(
                        (item: any) => item.createdByCycleCount
                    )
                );
            }
        }
        fetchData();
    }, [scannedInfo]);
    //#endregion

    //#region: search article barcode or identifiable feature
    const [fetchResult, setFetchResult] = useState<any>();
    const [contents, setContents] = useState<any>();
    const [newHUCFeatures, setNewHUCFeatures] = useState<any>();
    const [isHucToCreate, setIsHucToCreate] = useState<boolean>(false);

    async function scanArticleOrFeatures(scannedItem: any) {
        const query = gql`
            mutation executeFunction($functionName: String!, $event: JSON!) {
                executeFunction(functionName: $functionName, event: $event) {
                    status
                    output
                }
            }
        `;

        const variables = {
            // V2: same response as K_RF_scanArticleOrFeature, plus the article genericArticleComment
            functionName: 'RF_scan_article_or_feature',
            event: {
                input: { scannedItem }
            }
        };

        try {
            const cc_result = await graphqlRequestClient.request(query, variables);
            return cc_result;
        } catch (error) {
            showError(t('messages:error-executing-function'));
            console.log('executeFunctionError', error);
        }
    }

    useEffect(() => {
        if (scannedInfo) {
            setIsLoading(true);
            const fetchData = async () => {
                const response = await scanArticleOrFeatures(scannedInfo);
                // scanArticleOrFeatures returns undefined when the request throws (error already shown)
                const executeFunction = response?.executeFunction;
                if (!executeFunction) {
                    setResetForm(true);
                    setIsLoading(false);
                    setScannedInfo(undefined);
                    return;
                }
                if (executeFunction.status === 'ERROR') {
                    showError(executeFunction.output);
                    setResetForm(true);
                    setIsLoading(false);
                    setScannedInfo(undefined);
                } else if (
                    executeFunction.status === 'OK' &&
                    executeFunction.output?.status === 'KO'
                ) {
                    if (executeFunction.output?.output?.code === 'FAPI_000001') {
                        createCycleCountError(
                            currentCycleCountId,
                            `Step ${stepNumber} - ${t('messages:no-article')} - ${scannedInfo}`
                        );
                        showError(t('messages:no-article'));
                    } else {
                        showError(t(`errors:${executeFunction.output?.output?.code}`));
                        console.log('Backend_message', executeFunction.output?.output);
                    }
                    // setTriggerOnBack(true);
                    setResetForm(true);
                    setIsLoading(false);
                    setScannedInfo(undefined);
                } else {
                    // success path only: output.response is meaningful here
                    setFetchResult(executeFunction.output?.response);
                    const articleResponse = executeFunction.output?.response;
                    const featureType =
                        articleResponse.resType === 'serialNumber'
                            ? articleResponse.article.featureType
                            : articleResponse.articleLuBarcodes[0].article.featureType;
                    let contentsResults: any;
                    const fetchContents = async () => {
                        const query = gql`
                            query huCs(
                                $filters: HandlingUnitContentSearchFilters
                                $language: String = "en"
                            ) {
                                handlingUnitContents(filters: $filters, language: $language) {
                                    results {
                                        id
                                        stockOwnerId
                                        stockOwner {
                                            id
                                            name
                                        }
                                        article {
                                            description
                                            genericArticleComment
                                            name
                                            featureTypeText
                                            baseUnitWeight
                                        }
                                        quantity
                                        stockStatus
                                        stockStatusText
                                        handlingUnitId
                                        handlingUnit {
                                            name
                                            code
                                            type
                                            typeText
                                            category
                                            categoryText
                                            locationId
                                            location {
                                                name
                                                replenish
                                                category
                                                categoryText
                                            }
                                            parentHandlingUnit {
                                                name
                                            }
                                            stockOwner {
                                                name
                                            }
                                        }
                                        articleLuBarcodeId
                                        articleLuBarcode {
                                            barcodeId
                                            barcode {
                                                name
                                            }
                                        }
                                        handlingUnitContentFeatures {
                                            id
                                            featureCode {
                                                id
                                                name
                                                identifiable
                                                unique
                                                dateType
                                                mask
                                            }
                                            value
                                        }
                                    }
                                }
                            }
                        `;

                        const variables = {
                            filters: {
                                handlingUnitId: !huToCreate ? choosenHu.id : undefined,
                                articleId:
                                    articleResponse.resType === 'serialNumber'
                                        ? articleResponse.article.articleId
                                        : articleResponse.articleLuBarcodes[0].article.id
                            },
                            language: filteredLanguage
                        };

                        contentsResults = await graphqlRequestClient.request(query, variables);
                        setContents(contentsResults.handlingUnitContents.results);
                        setIsHucToCreate(contentsResults.handlingUnitContents.results.length === 0);
                    };
                    await fetchContents();
                }
            };
            fetchData();
        }
    }, [scannedInfo]);

    // perform checks and manage information for persistence storage and front-end errors
    useEffect(() => {
        if (scannedInfo && fetchResult && contents) {
            const processData = async () => {
                // Récupérer les features si nécessaire
                let featuresForNewHUC = newHUCFeatures;

                // The feature codes (with their mask) are needed when the content does not exist yet
                // (new HU or new content) and when the features come from a previous pass' CCM, whose
                // feature code snapshot may not carry the current mask.
                const shouldFetchFeatures =
                    (isHuToCreate || isHucToCreate || isHuFromCCM) &&
                    (fetchResult.resType === 'serialNumber'
                        ? fetchResult.article.featureType
                        : fetchResult.articleLuBarcodes[0].article.featureType) &&
                    !newHUCFeatures;

                if (shouldFetchFeatures) {
                    const query = gql`
                        query featureCodes($filters: FeatureCodeSearchFilters) {
                            featureCodes(filters: $filters) {
                                results {
                                    id
                                    name
                                    identifiable
                                    unique
                                    dateType
                                    mask
                                }
                            }
                        }
                    `;

                    const variables = {
                        filters: {
                            featureTypeDetail_FeatureType:
                                fetchResult.resType === 'serialNumber'
                                    ? fetchResult.article.featureType
                                    : fetchResult.articleLuBarcodes[0].article.featureType
                        }
                    };

                    const featureCodes = await graphqlRequestClient.request(query, variables);
                    const formattedFeatures: any[] = [];
                    featureCodes.featureCodes.results.forEach((item: any) => {
                        formattedFeatures.push({ featureCode: item, value: undefined });
                    });

                    featuresForNewHUC = formattedFeatures;
                    setNewHUCFeatures(formattedFeatures);
                }

                // Features stored on a CCM carry a snapshot of their feature code: refresh the mask from
                // the current feature codes so that ReviewFeatures validates the operator's entry against it.
                const withCurrentMask = (features: any) => {
                    if (!Array.isArray(features) || !featuresForNewHUC) return features;
                    return features.map((feature: any) => {
                        const current = featuresForNewHUC.find(
                            (item: any) =>
                                item.featureCode.id === feature?.featureCode?.id ||
                                item.featureCode.name === feature?.featureCode?.name
                        );
                        return current && feature?.featureCode
                            ? {
                                  ...feature,
                                  featureCode: {
                                      ...feature.featureCode,
                                      mask: current.featureCode.mask
                                  }
                              }
                            : feature;
                    });
                };

                const scannedArticleId =
                    fetchResult.resType === 'serialNumber'
                        ? fetchResult.article.articleId
                        : fetchResult.articleLuBarcodes[0].article.id;
                const currentCCMovement =
                    fetchResult.resType == 'serialNumber'
                        ? searchByIdInCCMs(currentCcmsCreatedByCc, scannedInfo)
                        : currentCCMovements.find(
                              (item: any) =>
                                  item.articleId === scannedArticleId &&
                                  item.handlingUnitNameStr === choosenHu?.name // name because if from CCM, there is no id
                          );

                // A content created by the cycle count on a previous pass only exists on its movement: the features
                // entered then are proposed again, still editable (ticket 37013)
                const ccmFeatures = currentCCMovement?.createdByCycleCount
                    ? normalizeCcmFeatures(currentCCMovement.features)
                    : [];
                const withCcmValues = (features: any) => {
                    if (ccmFeatures.length === 0) return features;
                    if (!Array.isArray(features)) return withCurrentMask(ccmFeatures);
                    return features.map((feature: any) => {
                        const stored = ccmFeatures.find(
                            (ccmFeature: any) =>
                                (ccmFeature.featureCode.id &&
                                    ccmFeature.featureCode.id === feature.featureCode?.id) ||
                                ccmFeature.featureCode.name === feature.featureCode?.name
                        );
                        return stored ? { ...feature, value: stored.value } : feature;
                    });
                };

                //set ExpectedFeatures depending if needed, created by new HU, not yet created but in CCMs (the movement
                // of this article in this HU) or retrieved from existing HU
                const expectedFeatures = isHuToCreate
                    ? featuresForNewHUC
                    : isHuFromCCM
                      ? withCcmValues(featuresForNewHUC)
                      : contents
                        ? contents.length != 0
                            ? contents?.[0]?.handlingUnitContentFeatures.filter(
                                  (feature: any) => !feature.featureCode.identifiable
                              )
                            : withCcmValues(featuresForNewHUC)
                        : undefined;

                //set content depending if needed, created by new HU, not yet created but in CCMs or retrieved from existing HU
                const content = isHuToCreate || isHuFromCCM ? undefined : contents?.[0];

                // define what will be sent to storage
                let workingObject: { [label: string]: any } = {};
                fetchResult.resType === 'serialNumber'
                    ? (workingObject = {
                          resType: fetchResult.resType,
                          article: { ...fetchResult.article, id: fetchResult.article.articleId },
                          feature: fetchResult.handlingUnitContentFeature,
                          handlingUnitContent: content,
                          expectedFeatures,
                          defaultQuantity: 1
                      })
                    : (workingObject = {
                          resType: fetchResult.resType,
                          article: fetchResult.articleLuBarcodes[0].article,
                          handlingUnitContent: isHucToCreate ? 'isHucToCreate' : content,
                          expectedFeatures
                      });

                //Used as reference to check if item scanned passX+n is the same as previous passes
                const ccmFromPreviousPass = currentCCMovements.find(
                    (item: any) =>
                        item.createdByCycleCount &&
                        item.handlingUnitNameStr === choosenHu?.name &&
                        item.articleId === workingObject.article.id
                );
                // Function to handle errors and reset state
                const handleCycleCountError = (messageKey: string, extra?: any) => {
                    createCycleCountError(
                        currentCycleCountId,
                        `Step ${stepNumber} - ${t(messageKey, extra)} - ${scannedInfo}`
                    );
                    showError(t(messageKey, extra));
                    setResetForm(true);
                    setScannedInfo(undefined);
                    setIsLoading(false);
                    setContents(undefined);
                };

                if (expectedArticleId) {
                    if (expectedArticleId !== workingObject.article.id) {
                        handleCycleCountError('messages:unexpected-scanned-item');
                    }
                } else if (
                    !currentCCMovement &&
                    ccmFromPreviousPass &&
                    ccmFromPreviousPass.articleId !== workingObject.article.id
                ) {
                    handleCycleCountError('messages:unexpected-scanned-item');
                } else if (
                    // No content of this article in the HU, or its features do not hold the serial number
                    fetchResult.resType === 'serialNumber' &&
                    !contents[0]?.handlingUnitContentFeatures?.some(
                        (item: any) => item.value === scannedInfo
                    )
                ) {
                    createCycleCountError(
                        currentCycleCountId,
                        `Step ${stepNumber} - ${t('messages:article-not-available-for-hu', {
                            huName: choosenHu.name
                        })} - ${scannedInfo}`
                    );
                    showError(
                        t('messages:article-not-available-for-hu', {
                            huName: choosenHu.name
                        })
                    );
                    setResetForm(true);
                    setScannedInfo(undefined);
                    setIsLoading(false);
                    setContents(undefined);
                } else {
                    if (currentCCMovement) {
                        if (
                            (currentCCMovement.status === 90 && currentCCMovement.quantityPass1) ||
                            (currentCCMovement.status === 190 && currentCCMovement.quantityPass2) ||
                            (currentCCMovement.status === 290 && currentCCMovement.quantityPass3)
                        ) {
                            if (!isOverwrittingModalVisible) {
                                setIsOverwrittingModalVisible(true);
                                Modal.confirm({
                                    title: (
                                        <span style={{ fontSize: '14px' }}>
                                            {t('messages:quantity-overwritting-confirm')}
                                        </span>
                                    ),
                                    onOk: () => {
                                        //RESTART HERE see how to refresh workingObject with the relevant value
                                        console.log('ConfirmQuantityOverwritting');
                                        const data = { ...workingObject, currentCCMovement };
                                        setTriggerRender(!triggerRender);
                                        storedObject[`step${stepNumber}`] = {
                                            ...storedObject[`step${stepNumber}`],
                                            data
                                        };
                                        if (
                                            storedObject[`step${stepNumber}`] &&
                                            Object.keys(storedObject[`step${stepNumber}`]).length !=
                                                0
                                        ) {
                                            storage.set(process, JSON.stringify(storedObject));
                                        }
                                        setIsOverwrittingModalVisible(false);
                                    },
                                    onCancel: () => {
                                        console.log('CancelQuantityOverwritting');
                                        setResetForm(true);
                                        setIsLoading(false);
                                        setScannedInfo(undefined);
                                        setFetchResult(undefined);
                                        setContents(undefined);
                                        setIsOverwrittingModalVisible(false);
                                    },
                                    okText: t('messages:confirm'),
                                    cancelText: t('messages:cancel'),
                                    bodyStyle: { fontSize: '2px' }
                                });
                            }
                        } else {
                            const data = { ...workingObject, currentCCMovement };
                            setTriggerRender(!triggerRender);
                            storedObject[`step${stepNumber}`] = {
                                ...storedObject[`step${stepNumber}`],
                                data
                            };
                            if (
                                storedObject[`step${stepNumber}`] &&
                                Object.keys(storedObject[`step${stepNumber}`]).length != 0
                            ) {
                                storage.set(process, JSON.stringify(storedObject));
                            }
                        }
                    } else {
                        const data = { ...workingObject, currentCCMovement };
                        setTriggerRender(!triggerRender);
                        storedObject[`step${stepNumber}`] = {
                            ...storedObject[`step${stepNumber}`],
                            data
                        };
                        if (
                            storedObject[`step${stepNumber}`] &&
                            Object.keys(storedObject[`step${stepNumber}`]).length != 0
                        ) {
                            storage.set(process, JSON.stringify(storedObject));
                        }
                    }
                }
            };
            processData();
        }
    }, [fetchResult, contents, newHUCFeatures]);

    // HU closure function
    const [isClosureLoading, setIsClosureLoading] = useState(false);

    // Location closure function (used if huManagement = false)
    async function closeLocation(cycleCountLineIds: any) {
        setIsClosureLoading(true);
        // Another terminal may have closed the location in the meantime: back to the cycle count choice
        const isStillOpen = await isCycleCountLineStillOpen(
            graphqlRequestClient,
            cycleCountLineIds[0],
            ['Pass 1 in progress', 'Pass 2 in progress', 'Pass 3 in progress'].map(cycleCountStatus)
        );
        if (isStillOpen === false) {
            showError(t('messages:location-already-closed'));
            storage.remove(process);
            setIsClosureLoading(false);
            setTriggerRender(!triggerRender);
            return;
        }
        const query = gql`
            mutation executeFunction($functionName: String!, $event: JSON!) {
                executeFunction(functionName: $functionName, event: $event) {
                    status
                    output
                }
            }
        `;

        const variables = {
            functionName: 'update_cycle_count_lines',
            event: {
                input: { cycleCountLineIds }
            }
        };

        try {
            const cc_result = await graphqlRequestClient.request(query, variables);
            if (cc_result.executeFunction.status === 'ERROR') {
                showError(cc_result.executeFunction.output);
            } else if (
                cc_result.executeFunction.status === 'OK' &&
                cc_result.executeFunction.output.status === 'KO'
            ) {
                showError(t(`errors:${cc_result.executeFunction.output.output.code}`));
                console.log('Backend_message', cc_result.executeFunction.output.output);
            } else {
                storage.remove(process);
                const newStoredObject = JSON.parse(storage.get(process) || '{}');

                const cc_output = cc_result.executeFunction.output;
                const updatedCycleCount = cc_output.cycleCount;
                const updatedCurrentCycleCountLines = cc_output.cycleCountLines;

                let isCurrentCCLineValidated = false;
                let nextCycleCountLine: any;
                if (
                    updatedCycleCount?.status === configs.CYCLE_COUNT_STATUS_PASS_1_VALIDATED ||
                    updatedCycleCount?.status === configs.CYCLE_COUNT_STATUS_PASS_2_VALIDATED ||
                    updatedCycleCount?.status === configs.CYCLE_COUNT_STATUS_VALIDATED ||
                    // closed once every line is validated (post_update-cycle_count_line)
                    updatedCycleCount?.status === cycleCountStatus('Closed')
                ) {
                    storage.remove(process);
                    showSuccess(t('messages:cycle-count-finished'));
                } else {
                    isCurrentCCLineValidated = updatedCurrentCycleCountLines.every(
                        (item: any) =>
                            item.status >= updatedCycleCount?.status &&
                            [
                                configs.CYCLE_COUNT_STATUS_PASS_1_VALIDATED,
                                configs.CYCLE_COUNT_STATUS_PASS_2_VALIDATED,
                                configs.CYCLE_COUNT_STATUS_VALIDATED
                            ].includes(item.status)
                    );
                    if (isCurrentCCLineValidated) {
                        showSuccess(t('messages:cycle-count-line-finished'));
                        //handle CClines to return the relevant one.
                        const updatedCycleCountLines = updatedCycleCount?.cycleCountLines.filter(
                            (ccl: any) => ccl.status <= updatedCycleCount.status
                        );
                        if (updatedCycleCountLines[0].status != updatedCycleCount.status) {
                            // Begin Update CCL status
                            const updateCycleCountLineMutation = gql`
                                mutation updateCycleCountLine(
                                    $id: String!
                                    $input: UpdateCycleCountLineInput!
                                ) {
                                    updateCycleCountLine(id: $id, input: $input) {
                                        id
                                        status
                                        statusText
                                        order
                                        articleId
                                        articleNameStr
                                        stockOwnerId
                                        stockOwnerNameStr
                                        locationId
                                        locationNameStr
                                        handlingUnitId
                                        handlingUnitNameStr
                                        parentHandlingUnitNameStr
                                        handlingUnitContentId
                                        cycleCountId
                                    }
                                }
                            `;
                            const updateCycleCountLineVariables = {
                                id: updatedCycleCountLines[0].id,
                                input: {
                                    status: updatedCycleCount.status
                                }
                            };
                            const updateCycleCountLineResponse = await graphqlRequestClient.request(
                                updateCycleCountLineMutation,
                                updateCycleCountLineVariables
                            );
                            nextCycleCountLine = updateCycleCountLineResponse.updateCycleCountLine;
                        } else {
                            nextCycleCountLine = updatedCycleCountLines[0];
                        }
                    } else {
                        nextCycleCountLine = updatedCurrentCycleCountLines;
                    }
                    if (nextCycleCountLine) {
                        newStoredObject['currentStep'] = 20;
                        const step10Data: { [label: string]: any } = {};
                        step10Data['cycleCount'] = updatedCycleCount;
                        step10Data['currentCycleCountLine'] = nextCycleCountLine;
                        newStoredObject[`step10`] = { previousStep: 0, data: step10Data };
                        storage.set(process, JSON.stringify(newStoredObject));
                    }
                }
                setTriggerRender(!triggerRender);
            }
            setIsClosureLoading(false);
        } catch (error) {
            showError(t('messages:error-executing-function'));
            console.log('executeFunctionError', error);
            setIsClosureLoading(false);
        }
    }

    useEffect(() => {
        if (triggerAlternativeSubmit1.triggerAlternativeSubmit1) {
            if (!alternativeSubmitInput1) {
                showError(
                    storedObject['step22']?.data?.chosenLocation.huManagement
                        ? 'messages:no-hu-to-close'
                        : t('messages:no-location-to-close')
                );
                triggerAlternativeSubmit1.setTriggerAlternativeSubmit1(false);
            } else {
                if (!storedObject['step22']?.data?.chosenLocation.huManagement) {
                    triggerAlternativeSubmit1.setTriggerAlternativeSubmit1(false);
                    closeLocation([currentCycleCountLineId]);
                } else {
                    // behaviour on closeHU
                    for (
                        let i = storedObject[`step${stepNumber}`].previousStep;
                        i <= stepNumber;
                        i++
                    ) {
                        delete storedObject[`step${i}`]?.data;
                    }
                    storedObject.currentStep = storedObject[`step${stepNumber}`].previousStep;
                    storage.set(process, JSON.stringify(storedObject));
                    triggerAlternativeSubmit1.setTriggerAlternativeSubmit1(false);
                    setTriggerRender(!triggerRender);
                }
            }
        }
    }, [triggerAlternativeSubmit1.triggerAlternativeSubmit1]);

    return <WrapperForm>{isLoading || isClosureLoading ? <ContentSpin /> : <></>}</WrapperForm>;
};
