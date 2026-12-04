export interface OverviewKpis {
  todayOrders: number;
  todayRevenue: number;
  activeUsers: number;
  totalAppUsers: number;
  buyerUsersCount: number;
  sellerUsersCount: number;
  partnerUsersCount: number;
  totalOrders: number;
  activeOrders: number;
  flaggedOrders: number;
  totalGmv: number;
  paidOnlineGmv: number;
  totalBookings: number;
  totalShops: number;
  pendingShopApprovals: number;
  totalProviders: number;
  pendingProviderApprovals: number;
  totalPartners: number;
  onlinePartners: number;
  pendingKycPartners: number;
  pendingCodTotal: number;
  pendingRefunds: number;
  openFraudAlerts: number;
  ruleViolationsCount: number;
  pendingSellerPayouts: number;
  pendingPartnerPayouts: number;
  razorpayCapturedCount: number;
}

export interface QuickSearchEntry {
  tab: "orders" | "vendors" | "riders" | "customers";
  type: string;
  title: string;
  sub: string;
  query: string;
}

export interface PeakHourBucket {
  hour: number;
  label: string;
  orders: number;
  revenue: number;
}

export interface LiveMapPoint {
  kind: "shop" | "rider" | "order";
  label: string;
  lat: number;
  lng: number;
  active: boolean;
}

export interface PlatformConfigRow {
  config_key: string;
  platform_fee: number;
  default_commission_percentage: number;
  base_delivery_fee: number;
  per_km_delivery_fee: number;
  partner_delivery_share_pct: number;
  company_delivery_share_pct: number;
  buyer_cancellation_fee: number;
  seller_rejection_penalty: number;
  partner_cancel_penalty: number;
  default_cod_limit: number;
  updated_at?: string;
}

export interface AgroShopRow {
  id: string;
  owner_user_id?: string | null;
  shop_name: string;
  owner_name: string;
  phone: string;
  village: string;
  taluka?: string;
  district: string;
  license_no: string;
  fssai_no?: string | null;
  gst_number?: string | null;
  verified: boolean;
  kyc_status?: string | null;
  kyc_rejection_reason?: string | null;
  aadhaar_doc_url?: string | null;
  license_doc_url?: string | null;
  gst_doc_url?: string | null;
  shop_front_photo_url?: string | null;
  kyc_submitted_at?: string | null;
  kyc_verified_at?: string | null;
  kyc_consent_accepted?: boolean;
  kyc_doc_errors?: Record<string, string> | null;
  kyc_auto_check?: {
    passed?: boolean;
    score?: number;
    summary?: string;
    checks?: Array<{ key: string; label: string; ok: boolean; message: string }>;
  } | null;
  kyc_verified_docs?: string[] | null;
  allow_self_delivery?: boolean;
  is_open?: boolean;
  open_time?: string | null;
  close_time?: string | null;
  commission_percentage?: number | null;
  delivery_radius_km?: number | null;
  seller_rejection_count?: number;
  fraud_strike_count?: number;
  blocked_until?: string | null;
  is_permanently_blocked?: boolean;
  suspension_reason?: string | null;
  strike_paused?: boolean;
  strike_paused_until?: string | null;
  strike_pause_reason?: string | null;
  created_at: string;
}

export interface ProviderRow {
  id: string;
  type: string;
  name: string;
  owner_name: string;
  phone: string;
  village: string;
  district: string;
  rate: number;
  rate_unit: string;
  available: boolean;
  verified: boolean;
  created_at: string;
}

export interface ShopProductRow {
  id: string;
  shop_id: string;
  price: number;
  in_stock: boolean;
  updated_at: string;
  agro_shops?: { shop_name?: string } | null;
  products?: { name?: string; technical_name?: string; pack_size?: string; type?: string } | null;
}

export interface ShopReviewRow {
  id: string;
  shop_id: string;
  rating: number;
  comment?: string | null;
  created_at: string;
  agro_shops?: { shop_name?: string } | null;
}

export interface DeliveryPartnerRow {
  id: string;
  user_id?: string | null;
  full_name: string;
  phone: string;
  email?: string | null;
  vehicle_type: string;
  vehicle_number: string;
  village: string;
  district: string;
  lat?: number | null;
  lng?: number | null;
  gps_updated_at?: string | null;
  is_online: boolean;
  verified: boolean;
  kyc_status?: string | null;
  aadhaar_front_url?: string | null;
  aadhaar_back_url?: string | null;
  selfie_url?: string | null;
  pan_url?: string | null;
  dl_url?: string | null;
  pending_cod_cash?: number;
  cod_cash_limit?: number;
  cancel_count?: number;
  penalty_warnings?: number;
  completed_deliveries?: number;
  declined_offers?: number;
  rating_score?: number;
  bank_account_holder?: string | null;
  bank_name?: string | null;
  bank_ifsc?: string | null;
  upi_id?: string | null;
  primary_device_id?: string | null;
  kyc_rejection_reason?: string | null;
  kyc_consent_accepted?: boolean;
  kyc_doc_errors?: Record<string, string> | null;
  kyc_auto_check?: {
    passed?: boolean;
    score?: number;
    summary?: string;
    checks?: Array<{ key: string; label: string; ok: boolean; message: string }>;
  } | null;
  kyc_verified_docs?: string[] | null;
  fraud_strike_count?: number;
  blocked_until?: string | null;
  is_permanently_blocked?: boolean;
  suspension_reason?: string | null;
  strike_paused?: boolean;
  strike_paused_until?: string | null;
  strike_pause_reason?: string | null;
  created_at: string;
}

export interface AdminOrderRow {
  id: string;
  order_code: string;
  shop_id: string;
  farmer_name: string;
  mobile: string;
  village: string;
  total_amount: number;
  delivery_mode: string;
  delivery_partner_id?: string | null;
  status: string;
  order_status?: string | null;
  payment_method?: string | null;
  payment_status?: string | null;
  payment_collected?: boolean;
  payment_gateway?: string | null;
  selected_bank_code?: string | null;
  razorpay_payment_id?: string | null;
  fraud_flagged?: boolean;
  fraud_reason?: string | null;
  payout_hold?: boolean;
  created_at: string;
  agro_shops?: { shop_name?: string; village?: string; district?: string } | null;
  delivery_partners?: { id?: string; full_name?: string; phone?: string } | null;
}

export interface AdminBookingRow {
  id: string;
  booking_code: string;
  farmer_name: string;
  farmer_phone: string;
  village: string;
  booking_date: string;
  acres: number;
  estimated_amount: number;
  status: string;
  created_at: string;
  providers?: { name?: string; type?: string; village?: string; district?: string } | null;
}

export interface RefundRequestRow {
  id: string;
  order_id: string;
  buyer_user_id: string;
  reason_code: string;
  description?: string | null;
  proof_photo_url: string;
  refund_amount: number;
  status: string;
  created_at: string;
  resolved_at?: string | null;
  orders?: { order_code?: string; total_amount?: number; farmer_name?: string; mobile?: string } | null;
  agro_shops?: { shop_name?: string } | null;
}

export interface FraudAlertRow {
  id: string;
  order_id?: string | null;
  alert_type: string;
  severity: string;
  matched_identifiers?: unknown;
  gps_distance_m?: number | null;
  details: string;
  status: string;
  created_at: string;
  reviewed_at?: string | null;
}
