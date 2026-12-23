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
import { gql } from 'graphql-request';
import { useEffect, useState } from 'react';
import { useAuth } from 'context/AuthContext';
import { isString } from 'lodash';
import moment from 'moment';
import { useRouter } from 'next/router';
import { useTranslationWithFallback as useTranslation } from '@helpers';
import graphqlRequestClient from 'graphql/graphqlRequestClient';

async function createCycleCountError(
    cycleCountId: string,
    message: string,
    errorCode?: string,
    lastTransactionId?: string
): Promise<boolean> {
    try {
        const createCCErrorMutation = gql`
            mutation createCycleCountError($input: CreateCycleCountErrorInput!) {
                createCycleCountError(input: $input) {
                    id
                    cycleCountId
                }
            }
        `;

        const createCCErrorVariables = {
            input: {
                cycleCountId,
                message,
                errorCode,
                lastTransactionId
            }
        };

        const createdCCError = await graphqlRequestClient.request(
            createCCErrorMutation,
            createCCErrorVariables
        );
    } catch (error) {
        console.log(error);
        return false;
    }

    return true;
}

// The features of a cycle count movement have been written in several shapes over time: the common
// format [{ featureCode: { id, name, ... }, id, value }] (ticket 37013), [{ CODE: { id, value } }], a single
// { CODE: { id, value } } object, a JSON string of one of them, or a list nested in another one.
// They are all read as the common format ("id" is the handling unit content feature id, if any).
function normalizeCcmFeatures(rawFeatures: any): any[] {
    let features = rawFeatures;
    if (features === null || features === undefined || features === '') return [];
    if (typeof features === 'string') {
        try {
            features = JSON.parse(features);
        } catch (error) {
            return [];
        }
    }
    if (!Array.isArray(features)) {
        if (typeof features !== 'object') return [];
        features =
            'featureCode' in features
                ? [features]
                : Object.entries(features).map(([name, data]) => ({ [name]: data }));
    }
    const normalized: any[] = [];
    features.forEach((item: any) => {
        if (Array.isArray(item)) {
            normalized.push(...normalizeCcmFeatures(item));
        } else if (item && typeof item === 'object' && 'featureCode' in item) {
            const featureCode =
                item.featureCode && typeof item.featureCode === 'object'
                    ? item.featureCode
                    : { name: item.featureCode };
            normalized.push({ featureCode, id: item.id ?? null, value: item.value });
        } else if (item && typeof item === 'object') {
            Object.entries(item).forEach(([name, data]: [string, any]) => {
                normalized.push(
                    data && typeof data === 'object'
                        ? { featureCode: { name }, id: data.id ?? null, value: data.value }
                        : { featureCode: { name }, id: null, value: data }
                );
            });
        }
    });
    return normalized;
}

// Movement whose identifiable feature (serial number) has the scanned value. A feature whose feature code
// does not say whether it is identifiable (older formats) is compared as well.
function searchByIdInCCMs(ccmArray: any[], idToSearch: string) {
    return (
        (ccmArray ?? []).find((ccm: any) =>
            normalizeCcmFeatures(ccm.features).some(
                (feature: any) =>
                    feature.featureCode?.identifiable !== false && feature.value === idToSearch
            )
        ) ?? null
    );
}

// A location can be closed while its line is in progress in the current pass of its cycle count:
// update_cycle_count_lines only closes such lines. Otherwise another terminal has already closed it
// (or the cycle count has moved on). Returns undefined when the check could not be made.
async function isCycleCountLineStillOpen(
    client: any,
    cycleCountLineId: string,
    inProgressStatuses: number[]
): Promise<boolean | undefined> {
    try {
        const query = gql`
            query cycleCountLine($id: String!) {
                cycleCountLine(id: $id) {
                    id
                    status
                    cycleCount {
                        status
                    }
                }
            }
        `;
        const result = await client.request(query, { id: cycleCountLineId });
        const line = result?.cycleCountLine;
        if (!line) {
            return undefined;
        }
        return line.status <= line.cycleCount?.status && inProgressStatuses.includes(line.status);
    } catch (error) {
        console.log(error);
        return undefined;
    }
}

export { createCycleCountError, searchByIdInCCMs, isCycleCountLineStillOpen, normalizeCcmFeatures };
