import type { ContactCategory } from '@/types/contact';

export type ContactSelectableType = 'person' | 'organization';

export interface ContactListItem {
  id: string;
  user_id?: string | null;
  tenant_id?: string | null;
  name: string;
  organization?: string | null;
  email?: string | null;
  phone?: string | null;
  contact_type: ContactSelectableType;
  category?: ContactCategory | string | null;
  avatar_url?: string;
  is_favorite?: boolean | null;
  usage_count?: number;
  last_used_at?: string | null;
  business_street?: string | null;
  business_house_number?: string | null;
  business_postal_code?: string | null;
  business_city?: string | null;
  business_country?: string | null;
  address?: string | null;
}

export interface ContactListItemWithAddress extends ContactListItem {
  formatted_address?: string;
}

export interface ContactUsageStat {
  contact_id: string;
  usage_count: number | null;
  last_used_at: string | null;
}
