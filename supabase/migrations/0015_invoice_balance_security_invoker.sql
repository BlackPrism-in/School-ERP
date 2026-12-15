-- invoice_balance was created as an ordinary view, which runs with the
-- privileges of its owner. The owner bypasses row-level security, so a query
-- on the view alone returned every school's invoices, even inside a request
-- transaction running as erp_app. Existing routes were safe only because they
-- joined the view to RLS-protected tables.
--
-- security_invoker makes the view evaluate the underlying tables as the
-- calling role, so tenant RLS applies to the view exactly as it does to
-- invoice, payment_allocation and payment.
alter view invoice_balance set (security_invoker = true);
