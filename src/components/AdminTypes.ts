export interface OverviewKpis {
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
  pendingSellerPayouts: number;
  pendingPartnerPayouts: number;
  razorpayCapturedCount: number;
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
  shop_name: string;
  owner_name: string;
  phone: string;
  village: string;
  taluka?: string;
  district: string;
  license_no: string;
  gst_number?: string | null;
  verified: boolean;
  allow_self_delivery?: boolean;
  seller_rejection_count?: number;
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

export interface DeliveryPartnerRow {
  id: string;
  full_name: string;
  phone: string;
  email?: string | null;
  vehicle_type: string;
  vehicle_number: string;
  village: string;
  district: string;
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
  rating_score?: number;
  bank_account_holder?: string | null;
  bank_name?: string | null;
  bank_ifsc?: string | null;
  upi_id?: string | null;
  primary_device_id?: string | null;
  created_at: string;
}

export interface AdminOrderRow {
  id: string;
  order_code: string;
  farmer_name: string;
  mobile: string;
  village: string;
  total_amount: number;
  delivery_mode: string;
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
