import { useEffect, useState } from "react";
import { useTranslation } from "../hooks/useTranslation.js";
import {
    deleteCommunity,
    fetchCommunities,
    fetchCommunityById,
    fetchCommunityPosts,
    joinCommunity,
} from "../services/communityService.js";
import FeedPostCard from "../components/FeedPostCard/FeedPostCard.jsx";
import CreatePostModal from "../components/CreatePostModal/CreatePostModal.jsx";
import CommunityFormModal from "../components/CommunityFormModal/CommunityFormModal.jsx";
import "./Communities.css";

const UNAUTHORIZED_STATUS = 401;

/**
 * Communities directory and detail view with community post creation (RF-86, RF-87, RN-14, CU-19).
 *
 * @param {Object} props - Component props.
 * @param {string} props.language - Active language code.
 * @param {Object} props.currentUser - Signed-in user object.
 * @param {() => void} [props.onSessionExpired] - Called on 401 responses.
 * @returns {JSX.Element} The rendered Communities page.
 */
function Communities({ language, currentUser, onSessionExpired }) {
    const translate = useTranslation(language);
    const [communities, setCommunities] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [selectedCommunity, setSelectedCommunity] = useState(null);
    const [posts, setPosts] = useState([]);
    const [isPrivateRestricted, setIsPrivateRestricted] = useState(false);
    const [isLoadingList, setIsLoadingList] = useState(true);
    const [isLoadingDetail, setIsLoadingDetail] = useState(false);
    const [hasError, setHasError] = useState(false);
    const [isJoiningId, setIsJoiningId] = useState(null);
    const [isComposerOpen, setIsComposerOpen] = useState(false);
    const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
    const [editingCommunity, setEditingCommunity] = useState(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        let isActive = true;
        const controller = new AbortController();

        fetchCommunities({ signal: controller.signal })
            .then((list) => {
                if (!isActive) {
                    return;
                }
                setCommunities(list);
                setHasError(false);
                setIsLoadingList(false);
            })
            .catch((error) => {
                if (!isActive || error.name === "AbortError") {
                    return;
                }
                if (error.status === UNAUTHORIZED_STATUS) {
                    onSessionExpired?.();
                    return;
                }
                setHasError(true);
                setIsLoadingList(false);
            });

        return () => {
            isActive = false;
            controller.abort();
        };
    }, [reloadTick, onSessionExpired]);

    useEffect(() => {
        if (!selectedId) {
            return undefined;
        }
        let isActive = true;
        const controller = new AbortController();

        Promise.all([
            fetchCommunityById(selectedId, { signal: controller.signal }),
            fetchCommunityPosts(selectedId, { signal: controller.signal }),
        ])
            .then(([detail, postsData]) => {
                if (!isActive) {
                    return;
                }
                setSelectedCommunity(detail.community);
                setIsPrivateRestricted(Boolean(detail.isPrivateRestricted || postsData.isPrivateRestricted));
                setPosts(Array.isArray(postsData.posts) ? postsData.posts : []);
                setIsLoadingDetail(false);
            })
            .catch((error) => {
                if (!isActive || error.name === "AbortError") {
                    return;
                }
                if (error.status === UNAUTHORIZED_STATUS) {
                    onSessionExpired?.();
                    return;
                }
                setIsLoadingDetail(false);
            });

        return () => {
            isActive = false;
            controller.abort();
        };
    }, [selectedId, onSessionExpired]);

    const handleJoin = async (communityId) => {
        setIsJoiningId(communityId);
        try {
            const { community } = await joinCommunity(communityId);
            setCommunities((prev) =>
                prev.map((item) => (item.id_community === communityId ? community : item))
            );
            if (selectedCommunity?.id_community === communityId) {
                setSelectedCommunity(community);
            }
        } catch (error) {
            if (error.status === UNAUTHORIZED_STATUS) {
                onSessionExpired?.();
            }
        } finally {
            setIsJoiningId(null);
        }
    };

    const handleOpenCommunity = (communityId) => {
        setIsLoadingDetail(true);
        setSelectedId(communityId);
    };

    const handlePostCreated = (newPost) => {
        setIsComposerOpen(false);
        setPosts((prev) => [
            { ...newPost, is_community_member: true },
            ...prev,
        ]);
    };

    const handleCommunityCreated = (createdCommunity) => {
        setIsCreateModalOpen(false);
        setCommunities((prev) => [createdCommunity, ...prev]);
        setSelectedCommunity(createdCommunity);
        setSelectedId(createdCommunity.id_community);
        setPosts([]);
        setIsPrivateRestricted(false);
    };

    const handleCommunityUpdated = (updatedCommunity) => {
        setEditingCommunity(null);
        setCommunities((prev) =>
            prev.map((item) => (
                item.id_community === updatedCommunity.id_community ? updatedCommunity : item
            ))
        );
        if (selectedCommunity?.id_community === updatedCommunity.id_community) {
            setSelectedCommunity(updatedCommunity);
        }
    };

    const handleDeleteCommunity = async (communityId) => {
        if (isDeleting || !window.confirm(translate("communities.deleteConfirm"))) {
            return;
        }
        setIsDeleting(true);
        try {
            await deleteCommunity(communityId);
            setCommunities((prev) => prev.filter((item) => item.id_community !== communityId));
            setSelectedId(null);
            setSelectedCommunity(null);
            setPosts([]);
        } catch (error) {
            if (error.status === UNAUTHORIZED_STATUS) {
                onSessionExpired?.();
            }
        } finally {
            setIsDeleting(false);
        }
    };

    if (selectedId && selectedCommunity) {
        return (
            <section className="communities-page" aria-labelledby="community-detail-title">
                <button
                    type="button"
                    className="communities-back-btn"
                    onClick={() => {
                        setSelectedId(null);
                        setSelectedCommunity(null);
                        setPosts([]);
                    }}
                >
                    ← {translate("communities.backToList")}
                </button>

                <article className="community-detail-card">
                    <div className="community-detail-header">
                        <div>
                            <div className="community-badges">
                                <span className="community-type-badge">
                                    {selectedCommunity.type === "PRIVATE"
                                        ? translate("communities.private")
                                        : translate("communities.public")}
                                </span>
                                <span className="community-members-badge">
                                    {translate("communities.members", { count: selectedCommunity.member_count })}
                                </span>
                            </div>
                            <h1 id="community-detail-title" className="community-detail-title">
                                {selectedCommunity.name}
                            </h1>
                            <p className="community-detail-desc">{selectedCommunity.description}</p>
                        </div>

                        <div className="community-detail-actions">
                            {selectedCommunity.is_admin && (
                                <>
                                    <button
                                        type="button"
                                        className="communities-btn communities-btn--secondary"
                                        onClick={() => setEditingCommunity(selectedCommunity)}
                                    >
                                        {translate("communities.editButton")}
                                    </button>
                                    <button
                                        type="button"
                                        className="communities-btn communities-btn--danger"
                                        disabled={isDeleting}
                                        onClick={() => handleDeleteCommunity(selectedCommunity.id_community)}
                                    >
                                        {translate("communities.deleteButton")}
                                    </button>
                                </>
                            )}
                            {selectedCommunity.is_member ? (
                                <button
                                    type="button"
                                    className="communities-btn communities-btn--primary"
                                    onClick={() => setIsComposerOpen(true)}
                                >
                                    {translate("communities.createPost")}
                                </button>
                            ) : selectedCommunity.type === "PUBLIC" ? (
                                <button
                                    type="button"
                                    className="communities-btn communities-btn--primary"
                                    disabled={isJoiningId === selectedCommunity.id_community}
                                    onClick={() => handleJoin(selectedCommunity.id_community)}
                                >
                                    {translate("communities.joinToPost")}
                                </button>
                            ) : null}
                        </div>
                    </div>

                    {selectedCommunity.rules && (
                        <p className="community-rules">
                            <strong>{translate("communities.rulesLabel")}:</strong> {selectedCommunity.rules}
                        </p>
                    )}

                    <div className="community-games-row">
                        <span className="community-games-label">{translate("communities.linkedGames")}:</span>
                        {selectedCommunity.videogames?.map((game) => (
                            <span key={game.id_videogame} className="community-game-pill">
                                {game.name}
                            </span>
                        ))}
                    </div>
                </article>

                <div className="community-posts-section">
                    <h2 className="communities-section-title">{translate("communities.postsTitle")}</h2>
                    {isLoadingDetail ? (
                        <p className="communities-state">{translate("communities.loadingPosts")}</p>
                    ) : isPrivateRestricted ? (
                        <p className="communities-state">{translate("communities.privateNotice")}</p>
                    ) : posts.length === 0 ? (
                        <p className="communities-state">{translate("communities.emptyPosts")}</p>
                    ) : (
                        <div className="community-posts-list">
                            {posts.map((post) => (
                                <FeedPostCard
                                    key={post.id_post}
                                    post={{ ...post, is_community_member: selectedCommunity.is_member }}
                                    language={language}
                                />
                            ))}
                        </div>
                    )}
                </div>

                <CreatePostModal
                    isOpen={isComposerOpen}
                    language={language}
                    user={currentUser}
                    community={selectedCommunity}
                    onClose={() => setIsComposerOpen(false)}
                    onCreated={handlePostCreated}
                />

                <CommunityFormModal
                    isOpen={Boolean(editingCommunity)}
                    language={language}
                    initialCommunity={editingCommunity}
                    onClose={() => setEditingCommunity(null)}
                    onSaved={handleCommunityUpdated}
                />
            </section>
        );
    }

    return (
        <section className="communities-page" aria-labelledby="communities-title">
            <header className="communities-header">
                <div className="communities-header-top">
                    <div>
                        <h1 id="communities-title" className="communities-title">
                            {translate("communities.title")}
                        </h1>
                        <p className="communities-subtitle">{translate("communities.subtitle")}</p>
                    </div>
                    <button
                        type="button"
                        className="communities-btn communities-btn--primary"
                        onClick={() => setIsCreateModalOpen(true)}
                    >
                        {translate("communities.createButton")}
                    </button>
                </div>
            </header>

            {isLoadingList && (
                <p className="communities-state">{translate("communities.loading")}</p>
            )}

            {hasError && (
                <div className="communities-error" role="alert">
                    <p>{translate("communities.loadError")}</p>
                    <button
                        type="button"
                        className="communities-btn communities-btn--primary"
                        onClick={() => {
                            setIsLoadingList(true);
                            setHasError(false);
                            setReloadTick((prev) => prev + 1);
                        }}
                    >
                        {translate("communities.retry")}
                    </button>
                </div>
            )}

            {!isLoadingList && !hasError && communities.length === 0 && (
                <p className="communities-state">{translate("communities.empty")}</p>
            )}

            <div className="communities-grid">
                {communities.map((community) => (
                    <article key={community.id_community} className="community-card">
                        <div className="community-badges">
                            <span className="community-type-badge">
                                {community.type === "PRIVATE"
                                    ? translate("communities.private")
                                    : translate("communities.public")}
                            </span>
                            <span className="community-members-badge">
                                {translate("communities.members", { count: community.member_count })}
                            </span>
                        </div>
                        <h2 className="community-card-title">{community.name}</h2>
                        <p className="community-card-desc">{community.description}</p>
                        <div className="community-games-row">
                            {community.videogames?.map((game) => (
                                <span key={game.id_videogame} className="community-game-pill">
                                    {game.name}
                                </span>
                            ))}
                        </div>
                        <div className="community-card-actions">
                            <button
                                type="button"
                                className="communities-btn communities-btn--secondary"
                                onClick={() => handleOpenCommunity(community.id_community)}
                            >
                                {translate("communities.open")}
                            </button>
                            {!community.is_member && community.type === "PUBLIC" && (
                                <button
                                    type="button"
                                    className="communities-btn communities-btn--primary"
                                    disabled={isJoiningId === community.id_community}
                                    onClick={() => handleJoin(community.id_community)}
                                >
                                    {translate("communities.join")}
                                </button>
                            )}
                            {community.is_member && (
                                <span className="community-member-tag">
                                    {translate("communities.joined")}
                                </span>
                            )}
                        </div>
                    </article>
                ))}
            </div>

            <CommunityFormModal
                isOpen={isCreateModalOpen}
                language={language}
                onClose={() => setIsCreateModalOpen(false)}
                onSaved={handleCommunityCreated}
            />
        </section>
    );
}

export default Communities;
