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
import { cookie, showError, LsIsSecured } from '@helpers';
import { ThemeSwitcherProvider } from 'react-css-theme-switcher';
import { useAppDispatch, useAppState } from 'context/AppContext';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useState } from 'react';
import { PageWithMainLayoutType } from 'helpers/types/pageWithLayout';
import { gql, GraphQLClient } from 'graphql-request';
import { ScreenSpin } from '@components';
import MessagePositionManager from 'components/common/dumb/Message/MessagePositionManager';

const themes = {
    dark: `/dark-theme.css`,
    light: `/light-theme.css`
};

type AppLayoutProps = {
    Component: PageWithMainLayoutType;
    pageProps: any;
    getLayout: any;
    Layout: any;
};

const AppLayout = ({ Component, pageProps, getLayout, Layout }: AppLayoutProps) => {
    const {
        userSettings,
        user: userFromState,
        pickAndPack,
        reception,
        returnReception,
        translations,
        configs,
        parameters,
        movementToProcess,
        pick,
        pack,
        gateEntry,
        visitorEntry,
        equipmentPositionRelease
    } = useAppState();
    const router = useRouter();
    const [storage, setStorage] = useState<any>(null);
    const dispatchUser = useAppDispatch();
    const [userSettingsLoading, setUserSettingsLoading] = useState<boolean>(false);
    const [getUserSettingsQuery, setGetUserSettingsQuery] = useState<boolean>(false);
    const [getTranslationSettingsQuery, setGetTranslationSettingsQuery] = useState<boolean>(false);
    const [getConfigSettingsQuery, setGetConfigSettingsQuery] = useState<boolean>(false);
    const [getParameterSettingsQuery, setGetParameterSettingsQuery] = useState<boolean>(false);

    // Initialize secure storage on client side only
    useEffect(() => {
        if (typeof window !== 'undefined') {
            setStorage(LsIsSecured());
        }
    }, []);

    const token = cookie.get('token');
    const user = userFromState ?? (cookie.get('user') ? JSON.parse(cookie.get('user')!) : {});
    const requestHeader = {
        authorization: `Bearer ${token}`
    };
    const graphqlRequestClient = new GraphQLClient(
        process.env.NEXT_PUBLIC_GRAPHQL_ENDPOINT as string,
        {
            headers: requestHeader
        }
    );

    const generalUserSettings = userSettings?.find((item: any) => {
        return 'globalParametersMobile' === item.code;
    });

    const [lang, setLang] = useState(generalUserSettings?.valueJson?.lang ?? router.locale);

    useEffect(() => {
        if (generalUserSettings?.valueJson?.lang) {
            setLang(generalUserSettings?.valueJson?.lang);
        }
    }, [generalUserSettings?.valueJson]);

    const theme = generalUserSettings?.valueJson?.theme ?? 'light';

    // #region save RF in LS
    const debounceTimeout = 1000; // 1 second delay

    // Only run localStorage operations when storage is available
    useEffect(() => {
        if (storage && pickAndPack) {
            const timer = setTimeout(() => {
                storage.set('pickAndPack', JSON.stringify(pickAndPack));
            }, debounceTimeout);
            return () => clearTimeout(timer);
        }
    }, [pickAndPack, storage]);

    useEffect(() => {
        if (storage && reception) {
            const timer = setTimeout(() => {
                storage.set('reception', JSON.stringify(reception));
            }, debounceTimeout);
            return () => clearTimeout(timer);
        }
    }, [reception, storage]);

    useEffect(() => {
        if (storage && returnReception) {
            const timer = setTimeout(() => {
                storage.set('returnReception', JSON.stringify(returnReception));
            }, debounceTimeout);
            return () => clearTimeout(timer);
        }
    }, [returnReception, storage]);

    useEffect(() => {
        if (storage && movementToProcess) {
            const timer = setTimeout(() => {
                storage.set('movementToProcess', JSON.stringify(movementToProcess));
            }, debounceTimeout);
            return () => clearTimeout(timer);
        }
    }, [movementToProcess, storage]);

    useEffect(() => {
        if (storage && pick) {
            const timer = setTimeout(() => {
                storage.set('pick', JSON.stringify(pick));
            }, debounceTimeout);
            return () => clearTimeout(timer);
        }
    }, [pick, storage]);

    useEffect(() => {
        if (storage && pack) {
            const timer = setTimeout(() => {
                storage.set('pack', JSON.stringify(pack));
            }, debounceTimeout);
            return () => clearTimeout(timer);
        }
    }, [pack, storage]);

    useEffect(() => {
        if (storage && equipmentPositionRelease) {
            const timer = setTimeout(() => {
                storage.set('equipmentPositionRelease', JSON.stringify(equipmentPositionRelease));
            }, debounceTimeout);
            return () => clearTimeout(timer);
        }
    }, [equipmentPositionRelease, storage]);

    useEffect(() => {
        if (storage && gateEntry) {
            const timer = setTimeout(() => {
                storage.set('gateEntry', JSON.stringify(gateEntry));
            }, debounceTimeout);
            return () => clearTimeout(timer);
        }
    }, [gateEntry, storage]);

    useEffect(() => {
        if (storage) {
            dispatchUser({
                type: 'UPDATE_BY_PROCESS',
                processName: 'pickAndPack',
                object: JSON.parse(storage.get('pickAndPack') || '{}')
            });
            dispatchUser({
                type: 'UPDATE_BY_PROCESS',
                processName: 'reception',
                object: JSON.parse(storage.get('reception') || '{}')
            });
            dispatchUser({
                type: 'UPDATE_BY_PROCESS',
                processName: 'returnReception',
                object: JSON.parse(storage.get('returnReception') || '{}')
            });
            dispatchUser({
                type: 'UPDATE_BY_PROCESS',
                processName: 'movementToProcess',
                object: JSON.parse(storage.get('movementToProcess') || '{}')
            });
            dispatchUser({
                type: 'UPDATE_BY_PROCESS',
                processName: 'pick',
                object: JSON.parse(storage.get('pick') || '{}')
            });
            dispatchUser({
                type: 'UPDATE_BY_PROCESS',
                processName: 'pack',
                object: JSON.parse(storage.get('pack') || '{}')
            });
            dispatchUser({
                type: 'UPDATE_BY_PROCESS',
                processName: 'equipmentPositionRelease',
                object: JSON.parse(storage.get('equipmentPositionRelease') || '{}')
            });
            dispatchUser({
                type: 'UPDATE_BY_PROCESS',
                processName: 'gateEntry',
                object: JSON.parse(storage.get('gateEntry') || '{}')
            });
        }
    }, [storage]);

    // #endregion

    const getUserSettings = useCallback(async () => {
        // Only the RF row is read, by its code: the mobile uses no other setting, and the pair
        // (warehouseWorkerId, code) is unique, so this returns at most one row whatever the page
        // size. Unfiltered, the query got the API's default page — the first 25 settings in id
        // order — and a back-office user has one setting per list screen: when the RF row fell
        // beyond them, the saved language was ignored at boot and the language picker tried to
        // create a second row (DB-000112).
        const query = gql`
            query getUserSettings($warehouseWorkerId: String!) {
                warehouseWorkerSettings(
                    filters: {
                        warehouseWorkerId: $warehouseWorkerId
                        code: "globalParametersMobile"
                    }
                ) {
                    results {
                        id
                        code
                        valueJson
                    }
                }
            }
        `;
        const variables = {
            warehouseWorkerId: user.id
        };
        try {
            let queryInfo: any = await graphqlRequestClient.request(query, variables);

            if (queryInfo.warehouseWorkerSettings.results.length > 0) {
                setGetUserSettingsQuery(true);
            }

            if (
                queryInfo.warehouseWorkerSettings.results.find(
                    (item: any) => item.code === 'globalParametersMobile'
                )?.valueJson?.lang === 'fr'
            ) {
                queryInfo.warehouseWorkerSettings.results.find(
                    (item: any) => item.code === 'globalParametersMobile'
                ).valueJson.lang = 'fr-FR';
            }

            const containsTestCode = queryInfo.warehouseWorkerSettings.results.some(
                (item: any) => item.code === 'globalParametersMobile'
            );

            const newSettings = containsTestCode
                ? queryInfo.warehouseWorkerSettings.results
                : [...queryInfo.warehouseWorkerSettings.results, ...userSettings];
            setLang(
                queryInfo.warehouseWorkerSettings.results.find(
                    (item: any) => item.code === 'globalParametersMobile'
                )?.valueJson?.lang ?? router.locale
            );
            dispatchUser({
                type: 'SWITCH_USER_SETTINGS',
                userSettings: newSettings
            });
        } catch (error) {
            console.log('error', error);
            showError('Error while fetching user settings');
        }
    }, [dispatchUser, userFromState]);

    const getTranslations = useCallback(async () => {
        const query = gql`
            query {
                translations(filters: { type: ["mobile", "*"] }, itemsPerPage: 999999999) {
                    count
                    results {
                        type
                        category
                        language
                        code
                        value
                    }
                }
            }
        `;
        try {
            const queryInfo: any = await graphqlRequestClient.request(query);
            dispatchUser({
                type: 'SET_TRANSLATIONS',
                translations: queryInfo.translations.results
            });
        } catch (error) {
            console.log('error', error);
            showError('Error while fetching translations');
            setGetTranslationSettingsQuery(true);
        }
    }, [dispatchUser, userFromState]);

    const getConfigs = useCallback(async () => {
        const query = gql`
            query {
                configs(filters: {}, itemsPerPage: 999999999) {
                    count
                    results {
                        id
                        translation
                        scope
                        code
                        value
                        system
                        # extras carries statusRole / color / icon; the kiosk resolves the
                        # appointment statuses from statusRole (see helpers/utils/appointmentStatuses)
                        extras
                    }
                }
            }
        `;
        try {
            const queryInfo: any = await graphqlRequestClient.request(query);
            dispatchUser({
                type: 'SET_CONFIGS',
                configs: queryInfo.configs.results
            });
        } catch (error) {
            console.log('error', error);
            showError('Error while fetching configs');
            setGetConfigSettingsQuery(true);
        }
    }, [dispatchUser, user]);

    const getParameters = useCallback(async () => {
        const query = gql`
            query {
                parameters(filters: {}, itemsPerPage: 999999999) {
                    count
                    results {
                        id
                        translation
                        scope
                        code
                        value
                        system
                        extras
                    }
                }
            }
        `;
        try {
            const queryInfo: any = await graphqlRequestClient.request(query);
            dispatchUser({
                type: 'SET_PARAMETERS',
                parameters: queryInfo.parameters.results
            });
        } catch (error) {
            console.log('error', error);
            showError('Error while fetching parameters');
            setGetParameterSettingsQuery(true);
        }
    }, [dispatchUser, user]);

    useEffect(() => {
        if (user && user?.id && router.pathname !== '/login') {
            getUserSettings();
            getTranslations();
            getConfigs();
            getParameters();
        } else {
            if (router.pathname === '/login') {
                setUserSettingsLoading(false);
                setGetUserSettingsQuery(false);
            }
        }
    }, [user, router.pathname]);

    useEffect(() => {
        if (
            (getTranslationSettingsQuery || translations?.length > 0) &&
            (getConfigSettingsQuery || configs?.length > 0) &&
            (getParameterSettingsQuery || parameters?.length > 0)
        ) {
            if (
                (getUserSettingsQuery && userSettings.length >= 1) ||
                (!getUserSettingsQuery && userSettings.length == 1)
            ) {
                setUserSettingsLoading(true);
            }
        } else {
            setUserSettingsLoading(false);
        }
    }, [user, translations, configs, parameters, getUserSettingsQuery, userSettings]);

    // The language the driver/visitor picked at kiosk step 10, if they have picked one yet.
    // Read outside the effect so it can be a dependency: the `gateEntry` / `visitorEntry` objects
    // get a new identity on every step dispatch, this derived string does not.
    const kioskChosenLang: string | undefined =
        gateEntry?.step10?.data?.lang ?? visitorEntry?.step10?.data?.lang;

    useEffect(() => {
        // The kiosks let the driver/visitor pick their own language for the duration of the flow
        // (gate-entry / visitor-entry step 10). The operator's saved `globalParametersMobile.lang`
        // resolves asynchronously, so without this guard a late user-settings fetch would yank the
        // locale back mid-flow and the driver would suddenly be reading someone else's language.
        // `router.asPath` carries NO locale prefix — Next.js exposes that separately as
        // `router.locale` — so this tests the bare path and matches on every locale.
        // Do not "fix" this to strip a prefix or to use `router.pathname`: measured on a running
        // kiosk, including after the client-side `router.push(..., { locale })` that the language
        // picker performs. What misleads is that the `routeChangeComplete` EVENT ARGUMENT does
        // carry the prefix while `asPath` does not, so route-change logs look like the opposite:
        //   browser URL /pl-PL/gate-entry -> event arg '/pl-PL/gate-entry', asPath '/gate-entry'
        const isKioskRoute = /^\/(gate-entry|visitor-entry)(\/|$|\?)/.test(router.asPath);
        // What must be protected is the driver's CHOICE, not the kiosk route as a whole. Skipping
        // the push on the route left the welcome screen — the language picker itself — stuck in the
        // default locale (en-US), because a wall-mounted tablet is opened straight at /gate-entry
        // and never passes through a screen that applies the operator's language. So a warehouse
        // running in German greeted every driver in English. Until step 10 stores a language, the
        // operator's own is the right default; from the moment it does, nothing may override it.
        // Depends on the route too, not just `lang`: the driver's choice must be undone when the
        // operator navigates OFF the kiosk, and `lang` does not change at that moment. Keyed on
        // `lang` alone, the whole app stayed in the driver's language for the rest of the session.
        // The `router.locale !== lang` guard is what stops that extra dependency from re-pushing
        // the same locale on every navigation.
        if (lang && !(isKioskRoute && kioskChosenLang) && router.locale !== lang) {
            router.push(router.asPath, router.asPath, { locale: lang });
        }
        // `kioskChosenLang` is the derived string, NOT the `gateEntry` / `visitorEntry` objects:
        // those get a new identity on every step dispatch, which would re-run this on each screen
        // of the flow.
    }, [lang, router.asPath, router.locale, kioskChosenLang]);

    if (
        userSettingsLoading === false &&
        router.pathname !== '/login' &&
        router.pathname !== '/reset-password' &&
        router.pathname !== '/forgot-password' &&
        user?.id != null
    ) {
        return <ScreenSpin />;
    }
    return (
        <ThemeSwitcherProvider defaultTheme={theme} themeMap={themes}>
            <MessagePositionManager />
            <Layout>{getLayout(<Component {...pageProps} />)}</Layout>
        </ThemeSwitcherProvider>
    );
};

export default AppLayout;
