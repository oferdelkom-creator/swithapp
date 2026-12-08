// Columns of dealer_leads a dealer may read. customer_user_id is deliberately absent:
// the database does not grant it to dealers (likes stay anonymous).
export const LEAD_COLUMNS =
  "id, name, phone, car_id, car_label, source, status, assignee, follow_up_on, notes, kind, request_details, created_at";
