import { YearStore } from '../lib/store';
import type { BridgeState, OpenNote, StandardNotesBridge } from '../lib/sn-bridge';
import type { CommonplaceYear } from '../types/commonplace';
import * as old from './markdown-0.1.11';

/**
 * One note, open on several devices at once. They meet at a server as Standard
 * Notes does it: a save made on top of the server's version is taken. If
 * another device was faster, this one either keeps its own text and sends that
 * all the same, or takes the server's; Standard Notes puts the loser aside as a
 * "conflicted copy", and no editor is told.
 */
export class Server {
  text: string;
  rev = 0;
  copies = 0;

  constructor(text: string) {
    this.text = text;
  }
}

export abstract class Device {
  saves = 0;
  protected readonly server: Server;
  protected rev: number;
  protected text: string;
  private unsent = false;

  constructor(server: Server) {
    this.server = server;
    this.rev = server.rev;
    this.text = server.text;
  }

  protected wrote(text: string) {
    this.text = text;
    this.unsent = true;
    this.saves += 1;
  }

  /** Another device's text is there now. */
  protected abstract show(text: string): void;

  /** Returns whether anything moved. */
  sync(keepsOwn = true): boolean {
    const { server } = this;
    if (!this.unsent && server.rev === this.rev) return false;
    if (this.unsent && server.rev !== this.rev) server.copies += 1;
    if (this.unsent && (server.rev === this.rev || keepsOwn)) {
      server.text = this.text;
      server.rev += 1;
      this.rev = server.rev;
      this.unsent = false;
      return true;
    }
    this.unsent = false;
    this.rev = server.rev;
    if (server.text !== this.text) {
      this.text = server.text;
      this.show(server.text);
    }
    return true;
  }
}

/** A device with this version of the editor. */
export class NewDevice extends Device {
  readonly store: YearStore;
  private note: OpenNote;
  private tell = () => {};

  constructor(server: Server) {
    super(server);
    this.note = { uuid: 'note-1', text: server.text, locked: false };
    const bridge = {
      subscribe: (f: () => void) => ((this.tell = f), () => {}),
      getSnapshot: (): BridgeState => ({ registered: true, note: this.note, componentData: {}, host: {} }),
      save: (_: string, text: string) => {
        this.note = { ...this.note, text };
        this.wrote(text);
        this.tell();
        return true;
      },
      setComponentData: () => {},
    };
    this.store = new YearStore(bridge as unknown as StandardNotesBridge);
  }

  protected show(text: string) {
    this.note = { ...this.note, text };
    this.tell();
  }

  get year(): CommonplaceYear {
    return this.store.getSnapshot().data;
  }

  change(update: (y: CommonplaceYear) => CommonplaceYear, label = 'Change') {
    this.store.change(label, update);
  }
}

/** A device where version 0.1.11 is still open: it takes what comes, and writes all it has. */
export class OldDevice extends Device {
  year: CommonplaceYear;

  constructor(server: Server) {
    super(server);
    this.year = old.parseMarkdown(server.text);
  }

  protected show(text: string) {
    this.year = old.parseMarkdown(text);
  }

  change(update: (y: CommonplaceYear) => CommonplaceYear) {
    this.year = { ...update(this.year), updatedAt: new Date().toISOString() };
    this.wrote(old.serializeMarkdown(this.year));
  }
}
