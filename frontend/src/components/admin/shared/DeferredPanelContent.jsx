import { memo, useState } from 'react';

// Mount on first visit, then retain the last visible props while hidden.
// This keeps search, pagination and filters without recomputing hidden tables.
const RetainedContent = memo(function RetainedContent({ children }) {
  return children;
}, (_previous, next) => !next.active);

export default function DeferredPanelContent({ active, children }) {
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  if (!active && !visited) return null;
  return <RetainedContent active={active}>{children}</RetainedContent>;
}
