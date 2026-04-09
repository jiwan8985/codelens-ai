import React from 'react';
import { createRoot } from 'react-dom/client';
import ReviewPanel from './ReviewPanel';

const root = document.getElementById('review-root');
if (root) {
  createRoot(root).render(<ReviewPanel />);
}
