import { useCallback, useEffect, useState } from "react";
import {
    loadMessageNotificationsPreference,
    saveMessageNotificationsPreference
} from "../services/messageNotificationsService.js";

const DEFAULT_PREFERENCE = true;

/**
 * Keeps the message notification preference of the signed-in account in localStorage.
 * The value is shared with the sidebar and the settings card.
 *
 * @param {string|null} userId - Signed-in account uuid, or null when there is no session.
 * @returns {{
 *   areMessageNotificationsEnabled: boolean,
 *   isSaving: boolean,
 *   hasSaveError: boolean,
 *   toggleMessageNotifications: () => Promise<void>
 * }} The stored preference, its save state and the toggle action.
 * @example
 * const { areMessageNotificationsEnabled } = useMessageNotificationsPreference(currentUser?.id ?? null);
 */
export function useMessageNotificationsPreference(userId) {
    const [areMessageNotificationsEnabled, setAreMessageNotificationsEnabled] = useState(
        DEFAULT_PREFERENCE
    );
    const [isSaving, setIsSaving] = useState(false);
    const [hasSaveError, setHasSaveError] = useState(false);

    useEffect(() => {
        let isActive = true;
        const loadPreference = async () => {
            const storedPreference = await loadMessageNotificationsPreference(userId);
            if (isActive) {
                setAreMessageNotificationsEnabled(storedPreference ?? DEFAULT_PREFERENCE);
            }
        };
        loadPreference();
        return () => {
            isActive = false;
        };
    }, [userId]);

    const toggleMessageNotifications = useCallback(async () => {
        if (userId === null || isSaving) {
            return;
        }
        const nextValue = !areMessageNotificationsEnabled;
        setIsSaving(true);
        setHasSaveError(false);
        const wasSaved = await saveMessageNotificationsPreference(userId, nextValue);
        setAreMessageNotificationsEnabled(wasSaved ? nextValue : areMessageNotificationsEnabled);
        setHasSaveError(!wasSaved);
        setIsSaving(false);
    }, [userId, isSaving, areMessageNotificationsEnabled]);

    return {
        areMessageNotificationsEnabled,
        isSaving,
        hasSaveError,
        toggleMessageNotifications
    };
}
