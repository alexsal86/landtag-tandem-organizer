-- Enable realtime for knowledge_documents table
ALTER TABLE public.knowledge_documents REPLICA IDENTITY FULL;

-- The initial knowledge_documents migration already registers the table.
