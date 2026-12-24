import { Modal } from './Modal';

export interface ShortcutGroup {
  title: string;
  items: Array<{ keys: string[]; description: string }>;
}

const DEFAULT_SHORTCUTS: ShortcutGroup[] = [
  {
    title: 'Views',
    items: [
      { keys: ['1'], description: 'Book' },
      { keys: ['2'], description: 'Desk' },
      { keys: ['3'], description: 'Quotes' },
      { keys: ['4'], description: 'Calendar' },
      { keys: ['5'], description: 'People' },
      { keys: ['6'], description: 'Themes' },
      { keys: ['7'], description: 'References' },
      { keys: ['8'], description: 'Insights' },
    ],
  },
  {
    title: 'Create',
    items: [
      { keys: ['n'], description: 'New lesson' },
      { keys: ['a'], description: 'Write: the whole year as text' },
      { keys: ['s'], description: 'New person' },
      { keys: ['r'], description: 'New book' },
      { keys: ['t'], description: 'New theme' },
      { keys: ['e'], description: 'Edit the year and its letter' },
    ],
  },
  {
    title: 'Navigation',
    items: [
      { keys: ['/'], description: 'Search' },
      { keys: ['i'], description: 'Starred lessons only, or all' },
      { keys: ['p'], description: 'Paper mode' },
      { keys: ['j'], description: 'Next lesson' },
      { keys: ['k'], description: 'Previous lesson' },
      { keys: ['f'], description: 'Star the lesson you are on' },
      { keys: ['Enter'], description: 'Open it' },
      { keys: ['Esc'], description: 'Close a window or the search' },
    ],
  },
  {
    title: 'On the Write page',
    items: [
      { keys: ['Enter', 'Enter'], description: 'After the last lesson: the next number' },
      { keys: ['Ctrl', 'Enter'], description: 'Put what is new or changed into the book' },
    ],
  },
  {
    title: 'In the Table',
    items: [
      { keys: ['Enter'], description: 'Open a cell; again to write it and go down' },
      { keys: ['Tab'], description: 'Next cell' },
      { keys: ['Shift', '↓'], description: 'Select more cells' },
      { keys: ['Ctrl', 'C'], description: 'Copy cells, Ctrl V to paste' },
      { keys: ['Ctrl', 'D'], description: 'Fill down' },
      { keys: ['Ctrl', 'Enter'], description: 'Write into every selected cell' },
      { keys: ['Alt', 'Enter'], description: 'Line break in a cell' },
      { keys: ['Space'], description: 'Open the lesson' },
      { keys: ['F6'], description: 'To the bar for the selected lessons, and back' },
    ],
  },
  {
    title: 'Other',
    items: [
      { keys: ['?'], description: 'These shortcuts' },
      { keys: ['Ctrl', 'Z'], description: 'Undo, Ctrl Shift Z to redo' },
    ],
  },
];

interface ShortcutsHelpProps {
  onClose: () => void;
  shortcuts?: ShortcutGroup[];
}

export function ShortcutsHelp({
  onClose,
  shortcuts = DEFAULT_SHORTCUTS,
}: ShortcutsHelpProps) {
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose} size="md">
      <div className="cp-shortcuts">
        {shortcuts.map((group) => (
          <section key={group.title} className="cp-shortcut-group">
            <h4 className="cp-shortcut-title">{group.title}</h4>
            <ul>
              {group.items.map((item, idx) => (
                <li key={idx} className="cp-shortcut-row">
                  <span className="cp-shortcut-keys">
                    {item.keys.map((k, i) => (
                      <kbd key={i} className="cp-kbd">
                        {k}
                      </kbd>
                    ))}
                  </span>
                  <span className="cp-shortcut-desc">{item.description}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}
