import { StarFilledIcon } from '../../lib/icons';
import type { Lesson } from '../../types/commonplace';
import { clip } from './clip';
import { LessonNumberBadge } from './LessonNumberBadge';

/** Says that a lesson is starred, where nothing is changed. */
export function StarMark({ lesson }: { lesson: Lesson }) {
  if (!lesson.important) return null;
  return (
    <span className="cp-star-mark" role="img" aria-label="Starred">
      <StarFilledIcon size={14} />
    </span>
  );
}

/** A lesson in one line of a list; pressing it opens it. */
export function LessonRow({ lesson, onOpen }: { lesson: Lesson; onOpen: (lesson: Lesson) => void }) {
  return (
    <li>
      <button type="button" className="cp-lesson-row" onClick={() => onOpen(lesson)}>
        <LessonNumberBadge number={lesson.number} />
        <span className="cp-lesson-row-text" dir="auto">
          {clip(lesson.title ?? lesson.body, 180)}
        </span>
        <StarMark lesson={lesson} />
      </button>
    </li>
  );
}
