-- Bootstrap the task document relation before applying its historical policies.
CREATE TABLE IF NOT EXISTS public.task_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL,
  user_id uuid NOT NULL,
  file_name text NOT NULL,
  file_path text NOT NULL,
  file_size bigint,
  file_type text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.task_documents ENABLE ROW LEVEL SECURITY;

INSERT INTO storage.buckets (id, name, public)
VALUES ('task-documents', 'task-documents', false)
ON CONFLICT (id) DO NOTHING;

-- Update RLS policies for task_documents table to allow all authenticated users
DROP POLICY IF EXISTS "Users can view their own task documents" ON public.task_documents;
DROP POLICY IF EXISTS "Users can create their own task documents" ON public.task_documents;
DROP POLICY IF EXISTS "Users can delete their own task documents" ON public.task_documents;

-- Create new policies that allow all authenticated users to access task documents
CREATE POLICY "All users can view task documents" 
ON public.task_documents 
FOR SELECT 
TO authenticated
USING (true);

CREATE POLICY "All users can create task documents" 
ON public.task_documents 
FOR INSERT 
TO authenticated
WITH CHECK (true);

CREATE POLICY "All users can delete task documents" 
ON public.task_documents 
FOR DELETE 
TO authenticated
USING (true);

-- Update storage policies for task-documents bucket to allow all authenticated users
DROP POLICY IF EXISTS "Users can view their own task documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload their own task documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their own task documents" ON storage.objects;

-- Create new storage policies that allow all authenticated users
CREATE POLICY "All users can view task documents" 
ON storage.objects 
FOR SELECT 
TO authenticated
USING (bucket_id = 'task-documents');

CREATE POLICY "All users can upload task documents" 
ON storage.objects 
FOR INSERT 
TO authenticated
WITH CHECK (bucket_id = 'task-documents');

CREATE POLICY "All users can delete task documents" 
ON storage.objects 
FOR DELETE 
TO authenticated
USING (bucket_id = 'task-documents');