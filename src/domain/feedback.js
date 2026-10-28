import { uid } from '../core/utils.js';
import { FEEDBACK_TYPES, FEEDBACK_STATUSES } from '../data/mutiara.js';

function validateFeedback(input) {
  const errors = [];
  if (!FEEDBACK_TYPES.includes(input.type)) errors.push('Please select a valid feedback category.');
  if (!input.location || !input.location.trim()) errors.push('Please provide the affected location or station area.');
  if (!input.message || input.message.trim().length < 10) errors.push('Please enter at least 10 characters of feedback details.');
  return errors;
}

export function createFeedback(input) {
  const errors = validateFeedback(input);
  if (errors.length) return { ok: false, errors };
  const id = 'MC-' + new Date().getFullYear() + '-' + uid('FB').split('-')[1].toUpperCase();
  return {
    ok: true,
    item: {
      id, type: input.type, location: input.location.trim(), message: input.message.trim(),
      status: 'Submitted', reply: '', repliedAt: null, createdAt: Date.now()
    }
  };
}

export function canSetFeedbackStatus(status) {
  return FEEDBACK_STATUSES.includes(status);
}
