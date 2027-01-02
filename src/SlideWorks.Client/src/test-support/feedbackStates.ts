import type { FeedbackThread } from '../feedback/useFeedback';

const base: FeedbackThread = {
  id: 'fb-waiting',
  authorName: 'Riley Chen',
  byAgent: false,
  isMe: false,
  body: 'The chart labels are hard to read from the back row.',
  approvalStatus: 'pending',
  rejectionReason: null,
  resolved: false,
  atLabel: '2 minutes ago',
  replies: [],
};

// The states a slide's feedback can be in, for the screenshots (SW-2070): waiting, approved with replies, not taken
// (D6) and resolved by the agent (D5).
export const feedbackStates: FeedbackThread[] = [
  base,
  {
    ...base,
    id: 'fb-approved',
    body: 'Can we lead with the customer quote?',
    approvalStatus: 'approved',
    atLabel: '1 hour ago',
    replies: [
      {
        id: 'fb-approved-1',
        authorName: 'Sam Rivera',
        byAgent: false,
        isMe: true,
        body: 'Yes, but keep it to one line.',
        approvalStatus: 'approved',
        rejectionReason: null,
        atLabel: '40 minutes ago',
      },
    ],
  },
  {
    ...base,
    id: 'fb-rejected',
    body: 'Add the full revenue table here.',
    approvalStatus: 'rejected',
    rejectionReason: 'It is in the appendix',
    atLabel: 'yesterday',
  },
  {
    ...base,
    id: 'fb-resolved',
    body: 'The title has a typo.',
    approvalStatus: 'approved',
    resolved: true,
    atLabel: 'yesterday',
    replies: [
      {
        id: 'fb-resolved-1',
        authorName: 'Claude',
        byAgent: true,
        isMe: false,
        body: 'Fixed the spelling in the title.',
        approvalStatus: 'approved',
        rejectionReason: null,
        atLabel: '3 hours ago',
      },
    ],
  },
];
