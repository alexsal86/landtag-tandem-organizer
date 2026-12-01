import { useState, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { debugConsole } from "@/utils/debugConsole";
import { fetchEntityTopicIds } from "@/features/topics/useEntityTopics";
import type { Document, DocumentFolder, Letter } from "../types";
import { notify } from "@/lib/notify";

import { documentSearchFilter } from "@/features/documents/documentSearch";
import type { DocumentSort } from "@/features/documents/documentListModel";

interface DocumentListOptions {
  search: string;
  categories: readonly string[];
  folderId: string | null | undefined;
  sort: DocumentSort;
}

export function useDocumentsData(activeTab: string, options?: DocumentListOptions) {
  const { user } = useAuth();
  const { currentTenant } = useTenant();

  const [documents, setDocuments] = useState<Document[]>([]);
  const [letters, setLetters] = useState<Letter[]>([]);
  const [folders, setFolders] = useState<DocumentFolder[]>([]);
  const [loading, setLoading] = useState(false);

  const PAGE_SIZE = 50;
  const [currentPage, setCurrentPage] = useState(0);
  const [totalDocuments, setTotalDocuments] = useState(0);
  const [hasMore, setHasMore] = useState(true);

  const request = useRef(0);
  const scope = JSON.stringify([currentTenant?.id, activeTab, options]);
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const [loadedScope, setLoadedScope] = useState<string>();

  const fetchDocuments = async (page = 0, append = false) => {
    if (!currentTenant) return;
    if (activeScope.current !== scope) return;
    const requestId = ++request.current;
    const isCurrent = () => request.current === requestId && activeScope.current === scope;
    setLoading(true);
    try {
      const from = page * PAGE_SIZE;
      let query = supabase
        .from('documents')
        .select('id, title, description, file_name, file_path, file_size, file_type, category, status, folder_id, document_type, source_letter_id, archived_attachments, created_at, updated_at, user_id, tenant_id', { count: 'exact' })
        .eq('tenant_id', currentTenant.id);

      if (options?.folderId === null) query = query.is('folder_id', null);
      if (options?.folderId) query = query.eq('folder_id', options.folderId);
      if (options?.categories.length) query = query.in('category', options.categories);
      if (options?.search.trim()) query = query.or(documentSearchFilter(options.search));

      const { data, error, count } = await query
        .order(options?.sort.key ?? 'created_at', { ascending: options?.sort.direction === 'asc' })
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);

      if (!isCurrent()) return;
      if (error) throw error;

      const topicMap = await fetchEntityTopicIds(
        "document",
        (data ?? []).map((doc) => doc.id),
        currentTenant.id,
      );
      const mappedDocs = (data || []).map((doc: Record<string, any>) => ({
        ...doc,
        topic_ids: topicMap[doc.id] ?? [],
        archived_attachments: Array.isArray(doc.archived_attachments) ? doc.archived_attachments : []
      })) as Document[];

      if (!isCurrent()) return;
      if (append) {
        setDocuments(prev => [...prev, ...mappedDocs]);
      } else {
        setDocuments(mappedDocs);
      }

      setLoadedScope(scope);
      setTotalDocuments(count ?? mappedDocs.length);
      setHasMore(from + mappedDocs.length < (count ?? 0));
      setCurrentPage(page);
    } catch (error: unknown) {
      if (!isCurrent()) return;
      setLoadedScope(scope);
      if (!append) {
        setDocuments([]);
        setHasMore(false);
      }
      notify.actionError("Dokumente laden", {
        error,
        impact: "Die Dokumentenliste bleibt möglicherweise unvollständig.",
        nextStep: "Laden Sie die Ansicht neu.",
      });
    } finally {
      if (isCurrent()) setLoading(false);
    }
  };

  const loadMoreDocuments = () => {
    if (hasMore && !loading) {
      fetchDocuments(currentPage + 1, true);
    }
  };

  const fetchFolders = async () => {
    if (!currentTenant) return;
    try {
      const [foldersResponse, folderDocumentsResponse] = await Promise.all([
        supabase
          .from('document_folders')
          .select('id, name, description, parent_folder_id, order_index, tenant_id, created_at, updated_at, user_id, color, icon')
          .eq('tenant_id', currentTenant.id)
          .order('order_index', { ascending: true }),
        supabase
          .from('documents')
          .select('folder_id')
          .eq('tenant_id', currentTenant.id)
          .not('folder_id', 'is', null),
      ]);

      if (foldersResponse.error) throw foldersResponse.error;
      if (folderDocumentsResponse.error) throw folderDocumentsResponse.error;

      const folderCounts = (folderDocumentsResponse.data || []).reduce((acc: Record<string, number>, doc: Record<string, any>) => {
        if (!doc.folder_id) return acc;
        acc[doc.folder_id] = (acc[doc.folder_id] || 0) + 1;
        return acc;
      }, {});

      const foldersWithCounts = (foldersResponse.data || []).map((folder: Record<string, any>) => ({
        ...folder,
        documentCount: folderCounts[folder.id] || 0,
      }));

      setFolders(foldersWithCounts as DocumentFolder[]);
    } catch (error: unknown) {
      debugConsole.error('Error fetching folders:', error);
    }
  };

  const fetchLetters = async () => {
    if (!currentTenant) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('letters')
        .select('id, title, subject, status, recipient_name, recipient_address, contact_id, sender_info_id, template_id, sent_date, sent_method, expected_response_date, created_by, created_at, updated_at, tenant_id, show_pagination')
        .eq('tenant_id', currentTenant.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      // Listen laden bewusst keinen Brieftext (Egress); der Editor lädt ihn beim Öffnen.
      setLetters((data || []).map((row) => ({ ...row, content: '', content_html: '' })) as Letter[]);
    } catch (error: unknown) {
      notify.actionError("Briefe laden", {
        error,
        impact: "Die Briefliste bleibt möglicherweise unvollständig.",
        nextStep: "Laden Sie die Ansicht neu.",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user && currentTenant) {
      if (activeTab === 'documents') {
        fetchFolders();
      } else {
        fetchLetters();
      }
    }
  }, [user, currentTenant, activeTab]);

  useEffect(() => {
    if (!user || !currentTenant || activeTab !== 'documents') return;
    const timer = window.setTimeout(() => void fetchDocuments(), options?.search.trim() ? 200 : 0);
    return () => {
      window.clearTimeout(timer);
      request.current++;
    };
  }, [user, scope]);

  const matchesScope = loadedScope === scope;
  return {
    documents: matchesScope ? documents : [], letters, folders,
    loading: loading || (activeTab === 'documents' && !!currentTenant && !matchesScope), setLoading,
    fetchDocuments, fetchFolders, fetchLetters, loadMoreDocuments,
    hasMore: matchesScope && hasMore, totalDocuments, currentPage,
    user, currentTenant,
  };
}
