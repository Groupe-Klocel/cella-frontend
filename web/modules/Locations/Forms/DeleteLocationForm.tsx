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
import { StepsPanel, WrapperForm, WrapperStepContent } from '@components';
import { showError, showSuccess } from '@helpers';
import { Button, Form, Modal, Select, Space } from 'antd';
import { useAuth } from 'context/AuthContext';
import { SimpleGetAllBLocksQuery, useSimpleGetAllBLocksQuery } from 'generated/graphql';
import { useTranslationWithFallback as useTranslation } from '@helpers';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { gql } from 'graphql-request';

const { Option } = Select;

export const DeleteLocationForm = () => {
    const { t } = useTranslation();
    const { graphqlRequestClient } = useAuth();
    const router = useRouter();
    const [blocks, setBlocks] = useState<any>();
    const [current, setCurrent] = useState(0);
    const [unsavedChanges, setUnsavedChanges] = useState(false); // tracks if form has unsaved changes
    const [createLoading, setCreateLoading] = useState(false);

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

    // Block to Aisle
    const [blockToSearch, setBlockToSearch] = useState<any>(null);

    const [aisleIdOptions, setAisleIdOptions] = useState<any>(null);
    // Block to Aisle
    const [aisleToSearch, setAisleToSearch] = useState<any>(null);
    const [columnIdOptions, setColumnIdOptions] = useState<any>(null);
    // Aisle to Column
    const [columnToSearch, setColumnToSearch] = useState<any>(null);
    const [levelIdOptions, setLevelIdOptions] = useState<any>(null);
    // Column to Level
    const [levelToSearch, setLevelToSearch] = useState<any>(null);
    const [positionIdOptions, setPositionIdOptions] = useState<any>(null);

    // TYPED SAFE ALL
    const [form] = Form.useForm();

    function removeDuplicatesAndSortMixed(arr: (string | number)[]) {
        return Array.from(new Set(arr)).sort((a, b) => {
            const aStr = a.toString();
            const bStr = b.toString();
            const aNum = parseFloat(aStr);
            const bNum = parseFloat(bStr);
            if (!isNaN(aNum) && !isNaN(bNum)) {
                return aNum - bNum;
            }
            return aStr.localeCompare(bStr, 'fr', { numeric: true });
        });
    }

    // Each list (aisles, columns, levels, positions) is asked to the API, filtered on the block
    // and on the values already chosen above it: `functions: count` groups the locations by the
    // requested field, so the answer holds one row per distinct value, whatever the size of the
    // block. The lists used to be derived from the first 9999 locations of the block only, which
    // would hide aisles, columns, levels and positions on bigger blocks (same defect as the
    // location labels print, ticket 37983).
    const fetchDistinctValues = async (
        field: 'aisle' | 'column' | 'level' | 'position',
        filters: { [key: string]: string }
    ): Promise<Array<string>> => {
        const query = gql`
            query deleteLocationsRangeValues($filters: LocationSearchFilters!, $functions: [JSON!]) {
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
            return removeDuplicatesAndSortMixed(values) as Array<string>;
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

    useEffect(() => {
        if (!blockToSearch) return;
        return loadOptions('aisle', { blockId: blockToSearch }, setAisleIdOptions);
    }, [blockToSearch]);

    useEffect(() => {
        if (!blockToSearch || !aisleToSearch) return;
        return loadOptions(
            'column',
            { blockId: blockToSearch, aisle: aisleToSearch },
            setColumnIdOptions
        );
    }, [blockToSearch, aisleToSearch]);

    useEffect(() => {
        if (!blockToSearch || !aisleToSearch || !columnToSearch) return;
        return loadOptions(
            'level',
            { blockId: blockToSearch, aisle: aisleToSearch, column: columnToSearch },
            setLevelIdOptions
        );
    }, [blockToSearch, aisleToSearch, columnToSearch]);

    useEffect(() => {
        if (!blockToSearch || !aisleToSearch || !columnToSearch || !levelToSearch) return;
        return loadOptions(
            'position',
            {
                blockId: blockToSearch,
                aisle: aisleToSearch,
                column: columnToSearch,
                level: levelToSearch
            },
            setPositionIdOptions
        );
    }, [blockToSearch, aisleToSearch, columnToSearch, levelToSearch]);

    const onBlockChange = (id: string) => {
        setBlockToSearch(id);
    };

    const onAisleChange = (id: string) => {
        setAisleToSearch(id);
    };

    const onColumnChange = (id: string) => {
        setColumnToSearch(id);
    };

    const onLevelChange = (id: string) => {
        setLevelToSearch(id);
    };

    // prompt the user if they try and leave with unsaved changes
    useEffect(() => {
        const handleWindowClose = (e: BeforeUnloadEvent) => {
            if (!unsavedChanges) return;
            e.preventDefault();
            return (e.returnValue = t('messages:confirm-leaving-page'));
        };
        const handleBrowseAway = () => {
            if (!unsavedChanges) return;
            if (window.confirm(t('messages:confirm-leaving-page'))) return;
            router.events.emit('routeChangeError');
            throw 'routeChange aborted.';
        };
        window.addEventListener('beforeunload', handleWindowClose);
        router.events.on('routeChangeStart', handleBrowseAway);
        return () => {
            window.removeEventListener('beforeunload', handleWindowClose);
            router.events.off('routeChangeStart', handleBrowseAway);
        };
    }, [unsavedChanges]);

    const bulkDeleteLocation = async () => {
        const formData = form.getFieldsValue(true);

        const bulkDeleteLocation = async (formData: any) => {
            const blockId = formData['input']['blockId'];
            setCreateLoading(true);
            try {
                const query = gql`
                    mutation executeFunction($functionName: String!, $event: JSON!) {
                        executeFunction(functionName: $functionName, event: $event) {
                            status
                            output
                        }
                    }
                `;
                const variables = {
                    functionName: 'bulk_delete_locations',
                    event: {
                        ...formData
                    }
                };

                const response = await graphqlRequestClient.request(query, variables);

                if (response.executeFunction.status === 'ERROR') {
                    showError(response.executeFunction.output);
                } else if (
                    response.executeFunction.status === 'OK' &&
                    response.executeFunction.output.status === 'KO'
                ) {
                    showError(t(`errors:${response.executeFunction.output.output.code}`));
                    console.log('Backend_message', response.executeFunction.output.output);
                } else {
                    showSuccess(t('messages:success-deleted'));
                    router.push(`/blocks/${blockId}`);
                }
                setCreateLoading(false);
            } catch (error) {
                showError(t('messages:error-executing-function'));
                console.log('executeFunctionError', error);
                setCreateLoading(false);
            }
        };

        bulkDeleteLocation({
            input: formData
        });
        setUnsavedChanges(false);
    };

    const handleClickNext = () => {
        form.validateFields()
            .then(() => {
                // Here make api call of something else
                setCurrent(current + 1);
                setUnsavedChanges(false);
            })
            .catch((err) => console.log(err));
    };

    const handleClickBack = () => {
        setCurrent(current - 1);
    };

    const onCancel = () => {
        setUnsavedChanges(false);
        Modal.confirm({
            title: t('messages:confirm-leaving-page'),
            onOk: () => {
                router.back();
            },
            okText: t('common:bool-yes'),
            cancelText: t('common:bool-no')
        });
    };

    const deleteSteps = [
        [
            <>
                <Form.Item
                    label={t('d:associatedBlock')}
                    name="blockId"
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

                <Form.Item
                    label={t('d:originAisle')}
                    name="originAisle"
                    rules={[
                        {
                            required: true,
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
                        onChange={onAisleChange}
                        allowClear
                    >
                        {aisleIdOptions?.map((aisle: any) => (
                            <Option key={aisle} value={aisle}>
                                {aisle}
                            </Option>
                        ))}
                    </Select>
                </Form.Item>

                <Form.Item
                    label={t('d:originColumn')}
                    name="originColumn"
                    rules={[
                        {
                            required: true,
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
                        onChange={onColumnChange}
                        allowClear
                    >
                        {columnIdOptions?.map((column: any) => (
                            <Option key={column} value={column}>
                                {column}
                            </Option>
                        ))}
                    </Select>
                </Form.Item>

                <Form.Item
                    label={t('d:originLevel')}
                    name="originLevel"
                    rules={[
                        {
                            required: true,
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
                        onChange={onLevelChange}
                        allowClear
                    >
                        {levelIdOptions?.map((level: any) => (
                            <Option key={level} value={level}>
                                {level}
                            </Option>
                        ))}
                    </Select>
                </Form.Item>

                <Form.Item
                    label={t('d:originPosition')}
                    name="originPosition"
                    rules={[
                        {
                            required: true,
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
                    >
                        {positionIdOptions?.map((position: any) => (
                            <Option key={position} value={position}>
                                {position}
                            </Option>
                        ))}
                    </Select>
                </Form.Item>
            </>
        ],
        [
            <>
                <Form.Item
                    label={t('d:finalAisle')}
                    name="finalAisle"
                    rules={[
                        {
                            required: true,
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
                        onChange={onAisleChange}
                        allowClear
                    >
                        {aisleIdOptions?.map((aisle: any) => (
                            <Option key={aisle} value={aisle}>
                                {aisle}
                            </Option>
                        ))}
                    </Select>
                </Form.Item>

                <Form.Item
                    label={t('d:finalColumn')}
                    name="finalColumn"
                    rules={[
                        {
                            required: true,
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
                        onChange={onColumnChange}
                        allowClear
                    >
                        {columnIdOptions?.map((column: any) => (
                            <Option key={column} value={column}>
                                {column}
                            </Option>
                        ))}
                    </Select>
                </Form.Item>

                <Form.Item
                    label={t('d:finalLevel')}
                    name="finalLevel"
                    rules={[
                        {
                            required: true,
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
                        onChange={onLevelChange}
                        allowClear
                    >
                        {levelIdOptions?.map((level: any) => (
                            <Option key={level} value={level}>
                                {level}
                            </Option>
                        ))}
                    </Select>
                </Form.Item>

                <Form.Item
                    label={t('d:finalPosition')}
                    name="finalPosition"
                    rules={[
                        {
                            required: true,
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
                    >
                        {positionIdOptions?.map((position: any) => (
                            <Option key={position} value={position}>
                                {position}
                            </Option>
                        ))}
                    </Select>
                </Form.Item>
            </>
        ]
    ];

    const steps = deleteSteps.map((element, index) => {
        let title = t('common:step-block-and-origin-location');
        if (index == 1) title = t('common:step-final-location');
        return {
            title: `${title}`,
            key: index
        };
    });

    return (
        <WrapperForm>
            {steps.length > 1 && <StepsPanel currentStep={current} steps={steps} />}
            <WrapperStepContent>
                <Form
                    form={form}
                    layout="vertical"
                    scrollToFirstError
                    onValuesChange={() => setUnsavedChanges(true)}
                >
                    {deleteSteps[current]}
                </Form>
            </WrapperStepContent>
            {current === 0 && steps.length > 1 ? (
                <div style={{ textAlign: 'center' }}>
                    <Button onClick={handleClickNext}>{t('actions:next-step')}</Button>
                </div>
            ) : current > 0 && current < steps.length - 1 ? (
                <div style={{ textAlign: 'center' }}>
                    <Space>
                        <Button onClick={handleClickBack}>{t('actions:back-step')}</Button>
                        <Button onClick={handleClickNext}>{t('actions:next-step')}</Button>
                    </Space>
                </div>
            ) : (
                <div style={{ textAlign: 'center' }}>
                    <Space>
                        {steps.length > 1 && (
                            <Button onClick={handleClickBack}>{t('actions:back-step')}</Button>
                        )}
                        <Button type="primary" loading={createLoading} onClick={bulkDeleteLocation}>
                            {t('actions:submit')}
                        </Button>
                        <Button onClick={onCancel}>{t('actions:cancel')}</Button>
                    </Space>
                </div>
            )}
        </WrapperForm>
    );
};
