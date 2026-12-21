// Status lists and defaults for the studio ERP, shared by server and admin UI.
export const ERP = {
  bookingStatuses: [
    { id: 'enquiry', label: 'Enquiry', tone: 'stone' },
    { id: 'quoted', label: 'Quoted', tone: 'blue' },
    { id: 'booked', label: 'Booked', tone: 'green' },
    { id: 'shooting', label: 'Shooting', tone: 'amber' },
    { id: 'editing', label: 'Editing', tone: 'amber' },
    { id: 'delivered', label: 'Delivered', tone: 'green' },
    { id: 'closed', label: 'Closed', tone: 'stone' },
    { id: 'cancelled', label: 'Cancelled', tone: 'red' },
  ],
  deliverableStatuses: [
    { id: 'pending', label: 'Not started', tone: 'stone' },
    { id: 'in-progress', label: 'In progress', tone: 'amber' },
    { id: 'review', label: 'Client review', tone: 'blue' },
    { id: 'delivered', label: 'Delivered', tone: 'green' },
  ],
  taskStatuses: [
    { id: 'todo', label: 'To do' },
    { id: 'doing', label: 'In progress' },
    { id: 'done', label: 'Done' },
  ],
  quoteStatuses: [
    { id: 'draft', label: 'Draft', tone: 'stone' },
    { id: 'sent', label: 'Sent', tone: 'blue' },
    { id: 'accepted', label: 'Accepted', tone: 'green' },
    { id: 'rejected', label: 'Rejected', tone: 'red' },
  ],
  // Standard commitments added to new bookings; `days` = due this many days after the last event.
  defaultDeliverables: [
    { title: 'Edited photos (online gallery)', days: 30 },
    { title: 'Highlight film', days: 45 },
    { title: 'Full wedding film', days: 60 },
    { title: 'Album', days: 75 },
  ],
  eventNames: ['Engagement', 'Pre-wedding shoot', 'Haldi', 'Mehendi', 'Sangeet', 'Wedding', 'Reception'],
  incomeCategories: ['Booking payment', 'Advance', 'Album / prints', 'Other income'],
  expenseCategories: ['Second shooter / crew', 'Editing', 'Travel', 'Stay & food', 'Equipment', 'Albums & printing', 'Software', 'Marketing', 'Rent & utilities', 'Other'],
  paymentMethods: ['UPI', 'Bank transfer', 'Cash', 'Card', 'Cheque'],
};
