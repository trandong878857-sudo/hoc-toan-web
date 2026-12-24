-- V3.4: luu yeu cau xuat hoa don ban hang dien tu gan voi don showroom.
CREATE TABLE IF NOT EXISTS order_invoice_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_code TEXT NOT NULL UNIQUE,
  buyer_name TEXT NOT NULL DEFAULT '',
  tax_code TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  receiver_email TEXT NOT NULL DEFAULT '',
  einvoice_status TEXT NOT NULL DEFAULT 'pending',
  einvoice_tracking_code TEXT NOT NULL DEFAULT '',
  einvoice_tracking_url TEXT NOT NULL DEFAULT '',
  einvoice_error TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
