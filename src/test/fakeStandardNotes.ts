import { act } from '@testing-library/react';
import { StandardNotesBridge } from '../lib/sn-bridge';

export interface Sent {
  action: string;
  data: Record<string, unknown>;
  messageId: string;
}

/**
 * The seam the tests use: a stand-in for Standard Notes that speaks the
 * component protocol to the editor and records everything it sends back.
 */
export class FakeStandardNotes {
  readonly sent: Sent[] = [];
  readonly bridge: StandardNotesBridge;
  private streamId?: string;

  constructor() {
    this.bridge = new StandardNotesBridge(window, (message) =>
      this.sent.push(message as unknown as Sent),
    );
  }

  private deliver(data: unknown) {
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', { data, origin: 'https://app.standardnotes.com' }),
      );
    });
  }

  /** What Standard Notes sends when the editor's iframe has loaded. */
  register({
    componentData = {},
    environment = 'web',
  }: { componentData?: Record<string, unknown>; environment?: string } = {}) {
    this.deliver({
      action: 'component-registered',
      sessionKey: 'session-1',
      componentData,
      data: { uuid: 'component-1', environment, platform: 'linux-web', activeThemeUrls: [] },
    });
    this.streamId = this.sent.find((m) => m.action === 'stream-context-item')?.messageId;
  }

  /** The open note, sent again on every change made elsewhere. */
  openNote(
    text: string,
    { uuid = 'note-1', locked = false, metadataOnly = false } = {},
  ) {
    this.deliver({
      action: 'reply',
      original: { messageId: this.streamId, action: 'stream-context-item' },
      data: {
        item: {
          uuid,
          content_type: 'Note',
          isMetadataUpdate: metadataOnly,
          content: {
            title: 'Commonplace',
            text,
            appData: { 'org.standardnotes.sn': { locked } },
          },
        },
      },
    });
  }

  /** What the editor saved, in order. */
  saves(): Array<{ uuid: string; text: string; preview: string }> {
    return this.sent
      .filter((m) => m.action === 'save-items')
      .map((m) => {
        const item = (m.data.items as Array<{ uuid: string; content: Record<string, string> }>)[0];
        return { uuid: item.uuid, text: item.content.text, preview: item.content.preview_plain };
      });
  }

  dispose() {
    this.bridge.dispose();
  }
}
