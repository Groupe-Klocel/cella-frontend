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

// Redmine #37894 — keep the reference data of a round when a backend function hands it back.
//
// The RF picking flows (pick, pick-and-pack) take the round once, through the full GraphQL query
// of their SelectRoundForm, and then replace `step10.data.round` wholesale with the `updatedRound`
// an `executeFunction` returns (`RF_pickAndPack_closeShippingPallet`, `RF_pick_validate`,
// `RF_pickAndPack_validate`, ...). Those functions select what *they* need, not what the screens
// display: `RF_pickAndPack_closeShippingPallet` returns the round advised addresses with no
// `roundLine.article`, an advised content article reduced to its id and name, and a location
// reduced to its name. The header, which reads the article's description and supplier code
// through `roundLine.article` (or the advised content's article), went blank right after
// "Close shipping HU" and stayed so until the next validation returned a fuller payload.
//
// The rule here: the function's payload is authoritative for everything it says (quantities,
// statuses, processed quantities, handling units...), and the snapshot already in memory fills
// what it does not say. Only keys absent from the payload are completed; a key present, even
// null, is kept as returned; arrays are never merged (a list the function returns is its own, a
// list it omits is taken whole from the snapshot). Lines are matched by id, so a line added by
// the function comes through untouched, and a line gone from the payload stays gone.

const isPlainObject = (value: any): boolean =>
    value !== null && typeof value === 'object' && !Array.isArray(value);

// Deep completion of `payload` with the keys it lacks in `snapshot`. Objects present on both sides
// are completed recursively, anything else present in the payload wins as is.
export const completeFromSnapshot = (payload: any, snapshot: any): any => {
    if (!isPlainObject(payload) || !isPlainObject(snapshot)) return payload;
    const completed: any = { ...payload };
    Object.keys(snapshot).forEach((key) => {
        if (!(key in payload)) {
            completed[key] = snapshot[key];
        } else if (isPlainObject(payload[key]) && isPlainObject(snapshot[key])) {
            completed[key] = completeFromSnapshot(payload[key], snapshot[key]);
        }
    });
    return completed;
};

// The round a function returned, completed line by line (by id) from the round kept in the
// process slice. Returns the payload untouched when there is nothing to complete it with.
export const completeRoundFromSnapshot = (updatedRound: any, previousRound: any): any => {
    if (!isPlainObject(updatedRound) || !isPlainObject(previousRound)) return updatedRound;
    const previousAddresses = new Map<string, any>(
        (previousRound.roundAdvisedAddresses ?? [])
            .filter((raa: any) => raa?.id)
            .map((raa: any) => [raa.id, raa])
    );
    const { roundAdvisedAddresses: previousList, ...previousRoundFields } = previousRound;
    const completed = completeFromSnapshot(updatedRound, previousRoundFields);
    if (Array.isArray(updatedRound.roundAdvisedAddresses)) {
        completed.roundAdvisedAddresses = updatedRound.roundAdvisedAddresses.map((raa: any) =>
            completeFromSnapshot(raa, previousAddresses.get(raa?.id))
        );
    } else if (!('roundAdvisedAddresses' in updatedRound) && Array.isArray(previousList)) {
        completed.roundAdvisedAddresses = previousList;
    }
    return completed;
};
