import { useEffect, useState } from "react";
import {
    fetchVideogameRequests,
    reviewVideogameRequest,
} from "../../services/videogameService.js";

/**
 * Moderation tab for reviewing player-submitted videogame registration requests (CU-15).
 *
 * @param {Object} props - Component props.
 * @param {(key: string, params?: Object) => string} props.translate - Translation helper.
 * @returns {JSX.Element}
 */
function ModerationGameRequests({ translate }) {
    const [requests, setRequests] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [busyId, setBusyId] = useState("");
    const [feedback, setFeedback] = useState({ type: "", message: "" });

    useEffect(() => {
        const controller = new AbortController();
        fetchVideogameRequests({ signal: controller.signal })
            .then((rows) => {
                setRequests(rows);
                setIsLoading(false);
            })
            .catch((error) => {
                if (error.name === "AbortError") {
                    return;
                }
                setFeedback({
                    type: "error",
                    message: error.message || translate("moderation.gameRequests.loadError"),
                });
                setIsLoading(false);
            });
        return () => controller.abort();
    }, [translate]);

    async function handleDecision(requestId, action) {
        setBusyId(requestId);
        setFeedback({ type: "", message: "" });
        try {
            await reviewVideogameRequest(requestId, action);
            setRequests((prev) => prev.filter((item) => item.id_request !== requestId));
            setFeedback({
                type: "success",
                message: action === "accept"
                    ? translate("moderation.gameRequests.acceptedSuccess")
                    : translate("moderation.gameRequests.rejectedSuccess"),
            });
        } catch (error) {
            setFeedback({
                type: "error",
                message: error.message || translate("moderation.detail.actionError"),
            });
        } finally {
            setBusyId("");
        }
    }

    return (
        <div className="mod-card">
            <div className="mod-card-head-row">
                <h2 className="mod-card-title">{translate("moderation.gameRequests.title")}</h2>
            </div>

            {feedback.message && (
                <p
                    className={`mod-feedback mod-feedback--${feedback.type || "success"}`}
                    role={feedback.type === "error" ? "alert" : "status"}
                >
                    {feedback.message}
                </p>
            )}

            {isLoading ? (
                <p className="mod-empty">{translate("moderation.gameRequests.loading")}</p>
            ) : requests.length === 0 ? (
                <p className="mod-empty">{translate("moderation.gameRequests.empty")}</p>
            ) : (
                <ul className="mod-list">
                    {requests.map((item) => {
                        const isBusy = busyId === item.id_request;
                        return (
                            <li key={item.id_request} className="mod-list-item">
                                <div className="mod-list-meta">
                                    <strong>{item.name}</strong>
                                    {item.genre ? ` · ${item.genre}` : ""}
                                    {item.platform ? ` · ${item.platform}` : ""}
                                    {item.requester?.username ? ` · @${item.requester.username}` : ""}
                                    <p>{item.description}</p>
                                </div>
                                <div className="mod-actions-row">
                                    <button
                                        type="button"
                                        className="mod-btn mod-btn--primary"
                                        disabled={isBusy}
                                        onClick={() => handleDecision(item.id_request, "accept")}
                                    >
                                        {translate("moderation.gameRequests.accept")}
                                    </button>
                                    <button
                                        type="button"
                                        className="mod-btn mod-btn--danger"
                                        disabled={isBusy}
                                        onClick={() => handleDecision(item.id_request, "reject")}
                                    >
                                        {translate("moderation.gameRequests.reject")}
                                    </button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

export default ModerationGameRequests;
