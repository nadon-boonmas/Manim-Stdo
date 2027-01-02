export interface Project {
  id: string;
  name: string;
  description: string;
  main_file: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectFile {
  path: string;
  name: string;
  size: number;
  is_main: boolean;
}

export interface ProjectAsset {
  id: string;
  project_id: string;
  name: string;
  category: string;
  relative_path: string;
  size: number;
  mime_type: string;
  created_at: string;
}
