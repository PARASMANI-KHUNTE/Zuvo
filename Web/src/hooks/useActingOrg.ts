"use client";
import { useEffect, useState } from "react";
import {
    ActiveOrgContextState,
    getActiveOrgContext,
    hydrateActiveOrgContext,
    subscribeOrgContext,
} from "@/lib/api";

export function useActingOrg(): ActiveOrgContextState {
    const [state, setState] = useState<ActiveOrgContextState>(() => getActiveOrgContext());

    useEffect(() => {
        const hydrated = hydrateActiveOrgContext();
        setState(hydrated);
        return subscribeOrgContext(() => {
            setState({ ...getActiveOrgContext() });
        });
    }, []);

    return state;
}
