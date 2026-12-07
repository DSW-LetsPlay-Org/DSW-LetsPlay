import { useEffect, useRef, useState } from "react";
import UserAvatar from "./UserAvatar/UserAvatar.jsx";
import "./MessageThreadHeader.css";

/**
 * Header of an open conversation: peer identity and an options menu to report
 * or block the peer (with a two-step block confirmation).
 *
 * @param {Object} props - Component props.
 * @param {Object} props.peer - Account of the other participant.
 * @param {boolean} props.isBlocking - Whether a block request is in progress.
 * @param {string|null} props.blockErrorKey - Translation key of the last block error.
 * @param {(key: string, values?: Object) => string} props.translate - Translation function.
 * @param {() => void} props.onBlock - Blocks the peer.
 * @param {() => void} [props.onReport] - Opens the report modal for the peer.
 * @returns {JSX.Element} The rendered header.
 */
function MessageThreadHeader({
    peer,
    isBlocking,
    blockErrorKey,
    translate,
    onBlock,
    onReport,
}) {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isConfirming, setIsConfirming] = useState(false);
    const menuWrapperRef = useRef(null);
    const peerName = peer.display_name || peer.username;

    useEffect(() => {
        if (!isMenuOpen) {
            return undefined;
        }

        function handleOutsideClick(event) {
            if (menuWrapperRef.current && !menuWrapperRef.current.contains(event.target)) {
                setIsMenuOpen(false);
            }
        }

        function handleEscapeKey(event) {
            if (event.key === "Escape") {
                setIsMenuOpen(false);
            }
        }

        document.addEventListener("mousedown", handleOutsideClick);
        window.addEventListener("keydown", handleEscapeKey);

        return () => {
            document.removeEventListener("mousedown", handleOutsideClick);
            window.removeEventListener("keydown", handleEscapeKey);
        };
    }, [isMenuOpen]);

    function handleReportClick() {
        setIsMenuOpen(false);
        onReport?.();
    }

    function handleBlockMenuClick() {
        setIsMenuOpen(false);
        setIsConfirming(true);
    }

    return (
        <header className="message-thread-header">
            <UserAvatar
                name={peerName}
                photoUrl={peer.profile_photo_url}
                className="message-thread-avatar"
            />
            <div className="message-thread-identity">
                <h2 className="message-thread-name">{peerName}</h2>
                <p className="message-thread-handle">@{peer.username}</p>
            </div>
            <div className="message-thread-block">
                {isConfirming ? (
                    <div className="message-thread-block-confirm" role="group">
                        <p>{translate("privacy.confirmBlock", { name: peerName })}</p>
                        <button
                            type="button"
                            className="message-thread-block-action"
                            disabled={isBlocking}
                            onClick={onBlock}
                        >
                            {translate("privacy.block")}
                        </button>
                        <button
                            type="button"
                            className="message-thread-block-cancel"
                            disabled={isBlocking}
                            onClick={() => setIsConfirming(false)}
                        >
                            {translate("follows.confirmCancel")}
                        </button>
                    </div>
                ) : (
                    <div className="message-thread-menu-wrapper" ref={menuWrapperRef}>
                        <button
                            type="button"
                            className="message-thread-menu-trigger"
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            aria-label={translate("report.moreOptions")}
                            onClick={() => setIsMenuOpen((prev) => !prev)}
                        >
                            •••
                        </button>
                        {isMenuOpen && (
                            <div className="message-thread-menu-dropdown" role="menu">
                                <button
                                    type="button"
                                    role="menuitem"
                                    className="message-thread-menu-item"
                                    onClick={handleReportClick}
                                >
                                    {translate("report.reportUser")}
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    className="message-thread-menu-item"
                                    onClick={handleBlockMenuClick}
                                >
                                    {translate("privacy.block")}
                                </button>
                            </div>
                        )}
                    </div>
                )}
                {blockErrorKey && (
                    <p className="message-thread-block-error" role="alert">
                        {translate(blockErrorKey)}
                    </p>
                )}
            </div>
        </header>
    );
}

export default MessageThreadHeader;
