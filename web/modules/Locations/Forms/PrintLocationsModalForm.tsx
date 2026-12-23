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
import { WrapperForm } from '@components';
import { useTranslationWithFallback as useTranslation } from '@helpers';
import { Card, Col, Divider, Form, InputNumber, Modal, Row, Select, Switch } from 'antd';
import { CheckOutlined, CloseOutlined } from '@ant-design/icons';
import { useEffect, useState } from 'react';
import { getLanguageCode, showError, showSuccess } from '@helpers';
import {
    SimpleGetAllBLocksQuery,
    useListParametersForAScopeQuery,
    useSimpleGetAllBLocksQuery
} from 'generated/graphql';
import { useAuth } from 'context/AuthContext';
import Text from 'antd/lib/typography/Text';
import { FormOptionType } from 'models/ModelsV2';
import { useRouter } from 'next/router';
import { gql } from 'graphql-request';

const { Option } = Select;

export interface IPrintLocationsModalFormProps {
    showModal: any;
}

const PrintLocationsModalForm = ({ showModal }: IPrintLocationsModalFormProps) => {
    const { t } = useTranslation();
    const [form] = Form.useForm();
    const { graphqlRequestClient } = useAuth();
    const errorMessageUpdateData = t('messages:error-update-data');
    const errorMessageEmptyInput = t('messages:error-message-empty-input');
    const [blocks, setBlocks] = useState<any>();
    const router = useRouter();
    const filteredLanguage = getLanguageCode(router);
    const [printers, setPrinters] = useState<Array<FormOptionType>>();
    const [printLanguage, setPrintLanguage] = useState<string>();
    const [printBlock, setPrintBlock] = useState(false);
    // Get default printing language
    const defaultPrintLanguage = useListParametersForAScopeQuery(graphqlRequestClient, {
        scope: 'global',
        code: 'default_print_language'
    });

    useEffect(() => {
        if (defaultPrintLanguage) {
            setPrintLanguage(defaultPrintLanguage.data?.listParametersForAScope[0].text);
        }
    }, [defaultPrintLanguage.data]);

    //List available blocks
    //To render simple blocks list for attached block selection (id and name without any filter)
    const blocksList = useSimpleGetAllBLocksQuery<Partial<SimpleGetAllBLocksQuery>, Error>(
        graphqlRequestClient,
        {
            itemsPerPage: 1000
        }
    );

    useEffect(() => {
        if (blocksList) {
            setBlocks(blocksList?.data?.blocks?.results);
        }
    }, [blocksList]);
    //chose block
    const [blockToSearch, setBlockToSearch] = useState<any>(null);
    const onBlockChange = (id: string, options: any) => {
        setBlockToSearch(id);
        form.setFieldsValue({ blockName: options.title });
    };
    //useStates to take the values to search at each choice
    const [originAisleToSearch, setOriginAisleToSearch] = useState<string | undefined>(undefined);
    const [finalAisleToSearch, setFinalAisleToSearch] = useState<string | undefined>(undefined);
    const [originColumnToSearch, setOriginColumnToSearch] = useState<string | undefined>(undefined);
    const [finalColumnToSearch, setFinalColumnToSearch] = useState<string | undefined>(undefined);
    const [originLevelToSearch, setOriginLevelToSearch] = useState<string | undefined>(undefined);
    const [finalLevelToSearch, setFinalLevelToSearch] = useState<string | undefined>(undefined);

    //onChange for each location property select
    const onInputChange = (value: string, source: string, setState: any) => {
        switch (source) {
            case 'origin':
                setState(value);
                break;
            case 'final':
                setState(value);
                break;
            default:
                console.log(`No source provided.`);
        }
    };

    // Each list (aisles, columns, levels, positions) is asked to the API, filtered on the block
    // and on the values already chosen above it: `functions: count` groups the locations by the
    // requested field, so the answer holds one row per distinct value, whatever the size of the
    // block. The lists used to be derived from the first 1000 locations of the block only, which
    // hid aisles, columns, levels and positions on bigger blocks (ticket 37983).
    const fetchDistinctValues = async (
        field: 'aisle' | 'column' | 'level' | 'position',
        filters: { [key: string]: string }
    ): Promise<Array<string>> => {
        const query = gql`
            query printLocationsRangeValues($filters: LocationSearchFilters!, $functions: [JSON!]) {
                locations(filters: $filters, functions: $functions, itemsPerPage: 9999) {
                    count
                    results {
                        ${field}
                    }
                }
            }
        `;
        try {
            const data: any = await graphqlRequestClient.request(query, {
                filters,
                functions: [{ function: 'count', fields: ['id'] }]
            });
            const values: Array<string> = (data?.locations?.results ?? [])
                .map((location: any) => location[field])
                .filter((value: any) => value !== null && value !== undefined && value !== '');
            // natural order: 2 before 10, letters alphabetically
            return Array.from(new Set(values)).sort((a, b) =>
                String(a).localeCompare(String(b), undefined, { numeric: true })
            );
        } catch (error) {
            console.error(`Error fetching the ${field} values of the block:`, error);
            return [];
        }
    };

    // Loads one list of options; the returned cleanup drops an answer that arrives after the
    // choice it depends on has changed again
    const loadOptions = (
        field: 'aisle' | 'column' | 'level' | 'position',
        filters: { [key: string]: string },
        setOptions: (options: Array<string>) => void
    ) => {
        let cancelled = false;
        fetchDistinctValues(field, filters).then((values) => {
            if (!cancelled) {
                setOptions(values);
            }
        });
        return () => {
            cancelled = true;
        };
    };

    //list aisles
    const [aisleValueOptions, setAisleValueOptions] = useState<any>(null);
    useEffect(() => {
        if (!blockToSearch) return;
        return loadOptions('aisle', { blockId: blockToSearch }, setAisleValueOptions);
    }, [blockToSearch]);

    //list columns
    const [originColumnValueOptions, setOriginColumnValueOptions] = useState<any>(null);
    const [finalColumnValueOptions, setFinalColumnValueOptions] = useState<any>(null);
    useEffect(() => {
        if (!blockToSearch || !originAisleToSearch) return;
        return loadOptions(
            'column',
            { blockId: blockToSearch, aisle: originAisleToSearch },
            setOriginColumnValueOptions
        );
    }, [blockToSearch, originAisleToSearch]);
    useEffect(() => {
        if (!blockToSearch || !finalAisleToSearch) return;
        return loadOptions(
            'column',
            { blockId: blockToSearch, aisle: finalAisleToSearch },
            setFinalColumnValueOptions
        );
    }, [blockToSearch, finalAisleToSearch]);

    //List levels
    const [originLevelValueOptions, setOriginLevelValueOptions] = useState<any>(null);
    const [finalLevelValueOptions, setFinalLevelValueOptions] = useState<any>(null);
    useEffect(() => {
        if (!blockToSearch || !originAisleToSearch || !originColumnToSearch) return;
        return loadOptions(
            'level',
            { blockId: blockToSearch, aisle: originAisleToSearch, column: originColumnToSearch },
            setOriginLevelValueOptions
        );
    }, [blockToSearch, originAisleToSearch, originColumnToSearch]);
    useEffect(() => {
        if (!blockToSearch || !finalAisleToSearch || !finalColumnToSearch) return;
        return loadOptions(
            'level',
            { blockId: blockToSearch, aisle: finalAisleToSearch, column: finalColumnToSearch },
            setFinalLevelValueOptions
        );
    }, [blockToSearch, finalAisleToSearch, finalColumnToSearch]);

    //List positions
    const [originPositionValueOptions, setOriginPositionValueOptions] = useState<any>(null);
    const [finalPositionValueOptions, setFinalPositionValueOptions] = useState<any>(null);
    useEffect(() => {
        if (!blockToSearch || !originAisleToSearch || !originColumnToSearch || !originLevelToSearch)
            return;
        return loadOptions(
            'position',
            {
                blockId: blockToSearch,
                aisle: originAisleToSearch,
                column: originColumnToSearch,
                level: originLevelToSearch
            },
            setOriginPositionValueOptions
        );
    }, [blockToSearch, originAisleToSearch, originColumnToSearch, originLevelToSearch]);
    useEffect(() => {
        if (!blockToSearch || !finalAisleToSearch || !finalColumnToSearch || !finalLevelToSearch)
            return;
        return loadOptions(
            'position',
            {
                blockId: blockToSearch,
                aisle: finalAisleToSearch,
                column: finalColumnToSearch,
                level: finalLevelToSearch
            },
            setFinalPositionValueOptions
        );
    }, [blockToSearch, finalAisleToSearch, finalColumnToSearch, finalLevelToSearch]);

    // Get all printers
    const printerList = useListParametersForAScopeQuery(graphqlRequestClient, {
        language: filteredLanguage,
        scope: 'printer'
    });
    useEffect(() => {
        if (printerList) {
            const newPrinters: Array<FormOptionType> = [];

            const cData = printerList?.data?.listParametersForAScope;
            if (cData) {
                cData.forEach((item) => {
                    newPrinters.push({ key: item.code, text: item.text });
                });
                setPrinters(newPrinters);
            }
        }
    }, [printerList.data]);

    const printData = async (inputForPrinting: any, copies: number, printer: string) => {
        const documentMutation = gql`
            mutation generateDocument(
                $documentName: String!
                $language: String!
                $printer: String
                $context: JSON!
            ) {
                generateDocument(
                    documentName: $documentName
                    language: $language
                    printer: $printer
                    context: $context
                ) {
                    __typename
                    ... on RenderedDocument {
                        url
                    }
                    ... on TemplateDoesNotExist {
                        message
                    }
                    ... on TemplateError {
                        message
                    }
                    ... on MissingContext {
                        message
                    }
                }
            }
        `;

        const documentVariables = {
            documentName: 'K_LocationLabel',
            language: printLanguage,
            printer,
            context: { ...inputForPrinting, copies }
        };

        const documentResult = await graphqlRequestClient.request(
            documentMutation,
            documentVariables
        );

        console.log('documentResult', documentResult);

        if (documentResult.generateDocument.__typename !== 'RenderedDocument') {
            showError(t('messages:error-print-data'));
        } else {
            if (printer) {
                showSuccess(t('messages:success-print-data'));
            } else {
                window.open(documentResult.generateDocument.url, '_blank');
            }
            showModal.setShowRangeLocationsModal(false);
        }
    };

    const handleCancel = () => {
        showModal.setShowRangeLocationsModal(false);
    };

    const onClickOk = () => {
        form.validateFields()
            .then(() => {
                const formData = form.getFieldsValue(true);
                const {
                    blockName,
                    originAisle,
                    originColumn,
                    originLevel,
                    originPosition,
                    finalAisle,
                    finalColumn,
                    finalLevel,
                    finalPosition,
                    printblock
                } = formData;
                const originLocationInput = {
                    blockName: blockName,
                    aisle: originAisle,
                    column: originColumn,
                    level: originLevel,
                    position: originPosition
                };

                const finalLocationInput = {
                    blockName: blockName,
                    aisle: finalAisle,
                    column: finalColumn,
                    level: finalLevel,
                    position: finalPosition
                };

                if (printblock) {
                    //from
                    originLocationInput.aisle = '';
                    originLocationInput.column = '';
                    originLocationInput.level = '';
                    originLocationInput.position = '';
                    //to
                    finalLocationInput.aisle = '';
                    finalLocationInput.column = '';
                    finalLocationInput.level = '';
                    finalLocationInput.position = '';
                }

                printData(
                    { originLocationInput, finalLocationInput },
                    formData.copies,
                    formData.printer
                );
            })
            .catch((err) => {
                showError(errorMessageUpdateData);
            });
    };
    const onPrintBlockChecked = (checked: boolean) => {
        setPrintBlock(checked);
    };
    const spanStyle = {
        marginRight: '10px'
    };
    return (
        <Modal
            title={t('actions:chose-locations-range')}
            open={showModal.showRangeLocationsModal}
            onOk={onClickOk}
            onCancel={handleCancel}
            width={800}
            bodyStyle={{ padding: '16px 24px' }}
        >
            <Form form={form} layout="vertical" scrollToFirstError size="small">
                <Row>
                    <Col span={24}>
                        <Form.Item
                            label={t('d:associatedBlock')}
                            name="blockId"
                            style={{ marginBottom: 5 }}
                            rules={[
                                {
                                    required: true,
                                    message: `${t('messages:error-message-select-a', {
                                        name: t('d:block')
                                    })}`
                                }
                            ]}
                        >
                            <Select
                                placeholder={`${t('messages:please-select-a', {
                                    name: t('d:block')
                                })}`}
                                onChange={onBlockChange}
                                allowClear
                            >
                                {blocks?.map((block: any) => (
                                    <Option key={block.id} value={block.id} title={block.name}>
                                        {block.name}
                                    </Option>
                                ))}
                            </Select>
                        </Form.Item>
                        <Row>
                            <span style={spanStyle}> {t('d:print_block')} : </span>
                            <Form.Item name="printblock">
                                <Switch
                                    checkedChildren={<CheckOutlined />}
                                    unCheckedChildren={<CloseOutlined />}
                                    checked={printBlock}
                                    onChange={onPrintBlockChecked}
                                />
                            </Form.Item>
                        </Row>
                    </Col>
                </Row>
                <Row>
                    <Col span={12} style={{ paddingRight: '8px' }}>
                        {printBlock ? (
                            <></>
                        ) : (
                            <Card type="inner" title="From:">
                                <Form.Item
                                    label={t('d:originAisle')}
                                    hidden={printBlock}
                                    name="originAisle"
                                    style={{ marginBottom: 5 }}
                                    rules={[
                                        {
                                            required: !printBlock,
                                            message: `${t('messages:error-message-select-an', {
                                                name: t('d:aisle')
                                            })}`
                                        }
                                    ]}
                                >
                                    <Select
                                        placeholder={`${t('messages:please-select-an', {
                                            name: t('d:aisle')
                                        })}`}
                                        onChange={(value: string) => {
                                            onInputChange(value, 'origin', setOriginAisleToSearch);
                                        }}
                                        allowClear
                                        disabled={blockToSearch ? false : true}
                                    >
                                        {aisleValueOptions?.map((aisle: any) => (
                                            <Option key={aisle} value={aisle}>
                                                {aisle}
                                            </Option>
                                        ))}
                                    </Select>
                                </Form.Item>

                                <Form.Item
                                    label={t('d:originColumn')}
                                    hidden={printBlock}
                                    name="originColumn"
                                    style={{ marginBottom: 5 }}
                                    rules={[
                                        {
                                            required: !printBlock,
                                            message: `${t('messages:error-message-select-a', {
                                                name: t('d:column')
                                            })}`
                                        }
                                    ]}
                                >
                                    <Select
                                        placeholder={`${t('messages:please-select-a', {
                                            name: t('d:column')
                                        })}`}
                                        onChange={(value: string) => {
                                            onInputChange(value, 'origin', setOriginColumnToSearch);
                                        }}
                                        allowClear
                                        disabled={
                                            blockToSearch && originAisleToSearch ? false : true
                                        }
                                    >
                                        {originColumnValueOptions?.map((column: any) => (
                                            <Option key={column} value={column}>
                                                {column}
                                            </Option>
                                        ))}
                                    </Select>
                                </Form.Item>

                                <Form.Item
                                    label={t('d:originLevel')}
                                    hidden={printBlock}
                                    name="originLevel"
                                    style={{ marginBottom: 5 }}
                                    rules={[
                                        {
                                            required: !printBlock,
                                            message: `${t('messages:error-message-select-a', {
                                                name: t('d:level')
                                            })}`
                                        }
                                    ]}
                                >
                                    <Select
                                        placeholder={`${t('messages:please-select-a', {
                                            name: t('d:level')
                                        })}`}
                                        onChange={(value: string) => {
                                            onInputChange(value, 'origin', setOriginLevelToSearch);
                                        }}
                                        allowClear
                                        disabled={
                                            blockToSearch &&
                                            originAisleToSearch &&
                                            originColumnToSearch
                                                ? false
                                                : true
                                        }
                                    >
                                        {originLevelValueOptions?.map((level: any) => (
                                            <Option key={level} value={level}>
                                                {level}
                                            </Option>
                                        ))}
                                    </Select>
                                </Form.Item>

                                <Form.Item
                                    label={t('d:originPosition')}
                                    hidden={printBlock}
                                    name="originPosition"
                                    style={{ marginBottom: 5 }}
                                    rules={[
                                        {
                                            required: !printBlock,
                                            message: `${t('messages:error-message-select-a', {
                                                name: t('d:position')
                                            })}`
                                        }
                                    ]}
                                >
                                    <Select
                                        placeholder={`${t('messages:please-select-a', {
                                            name: t('d:position')
                                        })}`}
                                        allowClear
                                        disabled={
                                            blockToSearch &&
                                            originAisleToSearch &&
                                            originColumnToSearch &&
                                            originLevelToSearch
                                                ? false
                                                : true
                                        }
                                    >
                                        {originPositionValueOptions?.map((position: any) => (
                                            <Option key={position} value={position}>
                                                {position}
                                            </Option>
                                        ))}
                                    </Select>
                                </Form.Item>
                            </Card>
                        )}
                    </Col>
                    <Col span={12} style={{ paddingLeft: '8px' }}>
                        {printBlock ? (
                            <></>
                        ) : (
                            <Card type="inner" title="To:">
                                <Form.Item
                                    label={t('d:finalAisle')}
                                    hidden={printBlock}
                                    name="finalAisle"
                                    style={{ marginBottom: 5 }}
                                    rules={[
                                        {
                                            required: !printBlock,
                                            message: `${t('messages:error-message-select-an', {
                                                name: t('d:aisle')
                                            })}`
                                        }
                                    ]}
                                >
                                    <Select
                                        placeholder={`${t('messages:please-select-an', {
                                            name: t('d:aisle')
                                        })}`}
                                        onChange={(value: string) => {
                                            onInputChange(value, 'final', setFinalAisleToSearch);
                                        }}
                                        allowClear
                                        disabled={blockToSearch ? false : true}
                                    >
                                        {aisleValueOptions?.map((aisle: any) => (
                                            <Option key={aisle} value={aisle}>
                                                {aisle}
                                            </Option>
                                        ))}
                                    </Select>
                                </Form.Item>

                                <Form.Item
                                    label={t('d:finalColumn')}
                                    hidden={printBlock}
                                    name="finalColumn"
                                    style={{ marginBottom: 5 }}
                                    rules={[
                                        {
                                            required: !printBlock,
                                            message: `${t('messages:error-message-select-a', {
                                                name: t('d:column')
                                            })}`
                                        }
                                    ]}
                                >
                                    <Select
                                        placeholder={`${t('messages:please-select-a', {
                                            name: t('d:column')
                                        })}`}
                                        onChange={(value: string) => {
                                            onInputChange(value, 'final', setFinalColumnToSearch);
                                        }}
                                        allowClear
                                        disabled={
                                            blockToSearch && finalAisleToSearch ? false : true
                                        }
                                    >
                                        {finalColumnValueOptions?.map((column: any) => (
                                            <Option key={column} value={column}>
                                                {column}
                                            </Option>
                                        ))}
                                    </Select>
                                </Form.Item>

                                <Form.Item
                                    label={t('d:finalLevel')}
                                    hidden={printBlock}
                                    name="finalLevel"
                                    style={{ marginBottom: 5 }}
                                    rules={[
                                        {
                                            required: !printBlock,
                                            message: `${t('messages:error-message-select-a', {
                                                name: t('d:level')
                                            })}`
                                        }
                                    ]}
                                >
                                    <Select
                                        placeholder={`${t('messages:please-select-a', {
                                            name: t('d:level')
                                        })}`}
                                        onChange={(value: string) => {
                                            onInputChange(value, 'final', setFinalLevelToSearch);
                                        }}
                                        allowClear
                                        disabled={
                                            blockToSearch &&
                                            finalAisleToSearch &&
                                            finalColumnToSearch
                                                ? false
                                                : true
                                        }
                                    >
                                        {finalLevelValueOptions?.map((level: any) => (
                                            <Option key={level} value={level}>
                                                {level}
                                            </Option>
                                        ))}
                                    </Select>
                                </Form.Item>

                                <Form.Item
                                    label={t('d:finalPosition')}
                                    hidden={printBlock}
                                    name="finalPosition"
                                    style={{ marginBottom: 5 }}
                                    rules={[
                                        {
                                            required: !printBlock,
                                            message: `${t('messages:error-message-select-a', {
                                                name: t('d:position')
                                            })}`
                                        }
                                    ]}
                                >
                                    <Select
                                        placeholder={`${t('messages:please-select-a', {
                                            name: t('d:position')
                                        })}`}
                                        allowClear
                                        disabled={
                                            blockToSearch &&
                                            finalAisleToSearch &&
                                            finalColumnToSearch &&
                                            finalLevelToSearch
                                                ? false
                                                : true
                                        }
                                    >
                                        {finalPositionValueOptions?.map((position: any) => (
                                            <Option key={position} value={position}>
                                                {position}
                                            </Option>
                                        ))}
                                    </Select>
                                </Form.Item>
                            </Card>
                        )}
                    </Col>
                </Row>
                <Divider style={{ margin: '12px 0px' }} />
                <Row>
                    <Form.Item
                        label={t('d:number-of-copies')}
                        name="copies"
                        rules={[{ required: true, message: errorMessageEmptyInput }]}
                        initialValue={1}
                    >
                        <InputNumber min={1} precision={0} />
                    </Form.Item>
                </Row>
                <Row>
                    <Form.Item label={t('d:printer')} name="printer">
                        <Select
                            placeholder={`${t('messages:please-select-a', {
                                name: t('d:printer')
                            })}`}
                            allowClear
                        >
                            {printers?.map((printer: any) => (
                                <Option key={printer.key} value={printer.key}>
                                    {printer.text}
                                </Option>
                            ))}
                        </Select>
                    </Form.Item>
                    {/* outside the Form.Item: with two children the item no longer binds the
                    Select (value / onChange), so the chosen printer was never submitted */}
                    <Text disabled italic style={{ fontSize: '10px' }}>
                        {t('messages:no-printer-behaviour')}
                    </Text>
                </Row>
            </Form>
        </Modal>
    );
};

export { PrintLocationsModalForm };
