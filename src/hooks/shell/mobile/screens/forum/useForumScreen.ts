'use client';

import { channelHierarchy, isPublicationRoot } from '@/utils/chat/channel/channel-hierarchy';
import { useMemo, useState, type FormEvent } from 'react';
import {
  useGroupMetadataEose,
  useGroups,
  useVisitor,
  useMessagesByGroup,
  type JsForumTag,
} from '@/services/nostr-bridge';
import { resolveChildGroups } from '@/utils/chat/forum/forum-view';
import { useForumPrefs } from '@/hooks/chat/forum/useForumPrefs';
import { hasExactThreadMatch, visibleForumThreads } from '@/utils/chat/forum/forum-threads';

/** One shared empty list, so a forum with no threads keeps a stable identity. */
const NO_CHILDREN: ReadonlyArray<string> = [];

/**
 * The phone forum's data and filters: its threads, search, tag chips, sort
 * and the two sheets. `selectChild` opens a thread, the one just created
 * included.
 */
export function useForumScreen(groupId: string, selectChild: (childId: string) => void = () => {}) {
  const groups = useGroups();

  const groupMetadataEose = useGroupMetadataEose();
  const messagesByGroup = useMessagesByGroup();
  const group = groups.find((g) => g.id === groupId);
  const visitor = useVisitor();
  const canCreate = !visitor && isPublicationRoot(group);
  const forumTags: ReadonlyArray<JsForumTag> = group?.forumTags ?? [];
  const { childrenByParent } = useMemo(() => channelHierarchy(groups), [groups]);
  const childIds = childrenByParent[groupId] ?? NO_CHILDREN;
  const children = useMemo(() => resolveChildGroups(childIds, groups), [childIds, groups]);

  // Shared with the desktop ForumView: same storage key, so the sort choice
  // survives crossing the breakpoint (see src/services/chat/forum/forum-prefs.ts).
  const { prefs, update: updatePrefs } = useForumPrefs(groupId);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTagIds, setSelectedTagIds] = useState<ReadonlyArray<string>>([]);
  const [showNewThread, setShowNewThread] = useState(false);
  const [showSort, setShowSort] = useState(false);
  const [prefillTitle, setPrefillTitle] = useState('');

  // Reset search + tag filters when the user navigates to a different
  // forum, in the same render rather than one commit after it.
  const [filtersForum, setFiltersForum] = useState(groupId);
  if (filtersForum !== groupId) {
    setFiltersForum(groupId);
    setShowNewThread(false);
    setSearchQuery('');
    setSelectedTagIds([]);
  }

  const exactMatch = useMemo(() => hasExactThreadMatch(children, searchQuery), [children, searchQuery]);
  const visibleThreads = useMemo(
    () => visibleForumThreads(children, searchQuery, selectedTagIds, prefs, messagesByGroup),
    [children, searchQuery, selectedTagIds, prefs, messagesByGroup],
  );

  const openNewThread = (initial = '') => {
    if (!canCreate) return;
    setPrefillTitle(initial);
    setShowNewThread(true);
  };
  const canCreateFromSearch = canCreate && !exactMatch && searchQuery.trim().length > 0;

  return {
    group,
    forumTags,
    children,
    visibleThreads,
    threadsLoading: children.length === 0 && !groupMetadataEose,
    prefs,
    updatePrefs,
    searchQuery,
    /** The search as typed, trimmed: what a new thread from it is titled. */
    query: searchQuery.trim(),
    setSearchQuery,
    /** Enter in the search box creates a thread named after it, when none has that name. */
    submitSearch: (e: FormEvent) => {
      e.preventDefault();
      if (canCreateFromSearch) openNewThread(searchQuery.trim());
    },
    selectedTagIds,
    clearTags: () => setSelectedTagIds([]),
    toggleTag: (id: string) => {
      setSelectedTagIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    },
    canCreateFromSearch,
    canCreate,
    showNewThread: canCreate && showNewThread,
    closeNewThread: () => setShowNewThread(false),
    prefillTitle,
    openNewThread,
    /** A thread was created from the sheet: close it, clear the search and open the thread. */
    onThreadCreated: (childId: string) => {
      setShowNewThread(false);
      setSearchQuery('');
      selectChild(childId);
    },
    showSort,
    setShowSort,
  };
}

export type ForumScreenState = ReturnType<typeof useForumScreen>;
