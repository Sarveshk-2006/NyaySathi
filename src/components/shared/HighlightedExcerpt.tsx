import React from 'react';
import { splitExcerptSegments } from '../../utils/excerptHighlight';

interface HighlightedExcerptProps {
  text: string;
  terms: string[];
}

export const HighlightedExcerpt: React.FC<HighlightedExcerptProps> = ({ text, terms }) => {
  const segments = splitExcerptSegments(text, terms);
  return (
    <span>
      {segments.map((segment, index) =>
        segment.highlighted ? (
          <mark
            key={index}
            className="bg-amber-200/80 text-slate-900 px-1 py-0.5 rounded font-semibold"
          >
            {segment.text}
          </mark>
        ) : (
          <React.Fragment key={index}>{segment.text}</React.Fragment>
        )
      )}
    </span>
  );
};

