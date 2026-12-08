import { useCallback, useState } from "react";
import { useMessageSocket } from "./useMessageSocket.js";

const MESSAGE_CREATED_EVENT = "message.created";

/**
 * Tracks conversations that received a message while the user was not reading them.
 * The state lives only in memory and is shared with the sidebar and the messages page.
 *
 * @param {Object} options - Hook options.
 * @param {string|null} options.currentUserId - Signed-in account uuid, or null.
 * @param {boolean} options.isMessagesView - Whether the messages page is open.
 * @returns {{
 *   unreadPeerIds: Set<string>,
 *   hasUnreadMessages: boolean,
 *   markPeerUnread: (peerId: string) => void,
 *   clearPeerUnread: (peerId: string) => void,
 *   clearAllUnread: () => void
 * }} Unread conversations and their updaters.
 * @example
 * const { hasUnreadMessages, markPeerUnread } = useUnreadMessages({
 *     currentUserId: user.id,
 *     isMessagesView: activeView === VIEWS.MESSAGES
 * });
 */
export function useUnreadMessages({ currentUserId, isMessagesView }) {
    const [unreadPeerIds, setUnreadPeerIds] = useState(() => new Set());

    const markPeerUnread = useCallback((peerId) => {
        if (typeof peerId !== "string" || peerId.trim() === "") {
            return;
        }
        setUnreadPeerIds((previous) => {
            if (previous.has(peerId)) {
                return previous;
            }
            const next = new Set(previous);
            next.add(peerId);
            return next;
        });
    }, []);

    const clearPeerUnread = useCallback((peerId) => {
        setUnreadPeerIds((previous) => {
            if (!previous.has(peerId)) {
                return previous;
            }
            const next = new Set(previous);
            next.delete(peerId);
            return next;
        });
    }, []);

    const clearAllUnread = useCallback(() => {
        setUnreadPeerIds(new Set());
    }, []);

    const handleSocketEvent = useCallback((event) => {
        if (event?.type !== MESSAGE_CREATED_EVENT) {
            return;
        }
        if (event.message?.id_recipient !== currentUserId) {
            return;
        }
        markPeerUnread(event.message?.id_sender);
    }, [currentUserId, markPeerUnread]);

    useMessageSocket(handleSocketEvent, {
        enabled: Boolean(currentUserId) && !isMessagesView
    });

    return {
        unreadPeerIds,
        hasUnreadMessages: unreadPeerIds.size > 0,
        markPeerUnread,
        clearPeerUnread,
        clearAllUnread
    };
}
