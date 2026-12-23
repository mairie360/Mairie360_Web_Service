import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { act, render } from '@testing-library/react';
import { Messaging } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging';

// MAIR-1515 (ATP F47): a short conversation opened from the list while another one was open was never marked read, and
// the read that was not sent was remembered as done. A read is kept until it is sent; a refused one is not repeated.
const conversations = [
  { id: 'chat-a', name: 'Service A', unreadCount: 0 },
  { id: 'chat-b', name: 'Service B', unreadCount: 1 },
];
const message = (id: string, conversationId: string) => ({ id, conversationId, content: `Message ${id}`, authorId: 'u2' });
const messages = [message('a1', 'chat-a'), message('b1', 'chat-b'), message('b2', 'chat-b')];

const VIEWPORT = 300, MESSAGE = 100;
const saved = ['scrollHeight', 'clientHeight'].map((name) => [name, Object.getOwnPropertyDescriptor(Element.prototype, name)!] as const);
const isRegion = (node: Element) => node.classList.contains('overflow-y-auto');
const rows = (node: Element) => [...node.querySelectorAll('[data-messaging-message-id]')];

// jsdom has no layout: a 300 px region over 100 px messages, so four messages scroll and two do not.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  Object.defineProperty(Element.prototype, 'scrollHeight', { configurable: true, get() { return isRegion(this) ? rows(this).length * MESSAGE : 0; } });
  Object.defineProperty(Element.prototype, 'clientHeight', { configurable: true, get() { return isRegion(this) ? VIEWPORT : 0; } });
  HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
    const region = this.closest('.overflow-y-auto') as HTMLElement | null;
    const box = (top: number, bottom: number) => ({ top, bottom, left: 0, right: 500, width: 500, height: bottom - top, x: 0, y: top, toJSON() {} }) as DOMRect;
    if (!region) return box(0, 0);
    if (region === this) return box(0, VIEWPORT);
    const index = rows(region).indexOf(this);
    return index < 0 ? box(0, 0) : box(index * MESSAGE - region.scrollTop, index * MESSAGE - region.scrollTop + MESSAGE - 10);
  };
});
afterEach(() => {
  vi.useRealTimers();
  delete (HTMLElement.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect;
  saved.forEach(([name, descriptor]) => Object.defineProperty(Element.prototype, name, descriptor));
});

const wait = (ms = 50) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
type Props = Partial<React.ComponentProps<typeof Messaging>>;
const thread = (props: Props) => <Messaging conversations={conversations} messages={messages} currentUserId="me" {...props} />;

describe('MAIR-1515 a short conversation is read when it is opened', () => {
  it('from the list, while another conversation was open', async () => {
    const read = vi.fn();
    const { rerender } = render(thread({ activeConversationId: 'chat-a', onReadVisibleMessages: read }));
    await wait();
    rerender(thread({ activeConversationId: 'chat-b', onReadVisibleMessages: read }));
    await wait();
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(conversations[1], expect.objectContaining({ id: 'b2' }));
    await wait(60_000);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('on a narrow screen, once the thread takes the place of the list', async () => {
    const read = vi.fn();
    const { rerender } = render(thread({ activeConversationId: 'chat-a', onReadVisibleMessages: read, threadHidden: true }));
    rerender(thread({ activeConversationId: 'chat-b', onReadVisibleMessages: read, threadHidden: true }));
    await wait(5_000);
    expect(read).not.toHaveBeenCalled();
    rerender(thread({ activeConversationId: 'chat-b', onReadVisibleMessages: read, threadHidden: false }));
    await wait();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('on a narrow screen, when its messages arrive and the thread is shown at once', async () => {
    const read = vi.fn();
    const { rerender } = render(thread({ activeConversationId: 'chat-a', onReadVisibleMessages: read, threadHidden: true }));
    await wait();
    rerender(thread({ activeConversationId: 'chat-b', onReadVisibleMessages: read, threadHidden: false }));
    await wait();
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(conversations[1], expect.objectContaining({ id: 'b2' }));
  });

  it('while the read of the previous conversation is still running', async () => {
    let finish!: () => void;
    const unread = [{ ...conversations[0], unreadCount: 1 }, conversations[1]];
    const read = vi.fn((conversation: { id: string | number }) => conversation.id === 'chat-a' ? new Promise<void>((resolve) => { finish = resolve; }) : undefined);
    const { rerender } = render(thread({ conversations: unread, activeConversationId: 'chat-a', onReadVisibleMessages: read }));
    await wait();
    expect(read).toHaveBeenCalledTimes(1);
    rerender(thread({ conversations: unread, activeConversationId: 'chat-b', onReadVisibleMessages: read }));
    await wait(3_000);
    expect(read, 'one request at a time').toHaveBeenCalledTimes(1);
    await act(async () => finish());
    await wait(3_000);
    expect(read.mock.calls.map(([conversation]) => conversation.id)).toEqual(['chat-a', 'chat-b']);
  });

  it('once its messages are confirmed, when the known ones were shown first', async () => {
    const read = vi.fn();
    const { rerender } = render(thread({ activeConversationId: 'chat-b', onReadVisibleMessages: undefined }));
    await wait();
    rerender(thread({ activeConversationId: 'chat-b', onReadVisibleMessages: read }));
    await wait();
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe('MAIR-1515 the outcome of a read', () => {
  it('one that was not sent is tried again until it is, then no more', async () => {
    const read = vi.fn<() => 'dropped' | undefined>().mockReturnValueOnce('dropped').mockReturnValueOnce('dropped').mockReturnValue(undefined);
    render(thread({ activeConversationId: 'chat-b', onReadVisibleMessages: read }));
    await wait(60_000);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('one that was not sent is still to do when the unread count changes', async () => {
    const unread = (count: number) => [conversations[0], { ...conversations[1], unreadCount: count }];
    const read = vi.fn<() => 'dropped' | undefined>().mockReturnValueOnce('dropped').mockReturnValue(undefined);
    const { rerender } = render(thread({ conversations: unread(2), activeConversationId: 'chat-b', onReadVisibleMessages: read }));
    await wait();
    expect(read).toHaveBeenCalledTimes(1);
    rerender(thread({ conversations: unread(1), activeConversationId: 'chat-b', onReadVisibleMessages: read }));
    await wait(60_000);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('one that was sent is not asked again when the unread count changes', async () => {
    const unread = (count: number) => [conversations[0], { ...conversations[1], unreadCount: count }];
    const read = vi.fn(async () => false);
    const { rerender } = render(thread({ conversations: unread(2), activeConversationId: 'chat-b', onReadVisibleMessages: read }));
    await wait();
    rerender(thread({ conversations: unread(1), activeConversationId: 'chat-b', onReadVisibleMessages: read }));
    await wait(60_000);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('one that the server refused is not repeated', async () => {
    const read = vi.fn(async () => false);
    const { rerender } = render(thread({ activeConversationId: 'chat-b', onReadVisibleMessages: read }));
    await wait(60_000);
    rerender(thread({ activeConversationId: 'chat-b', onReadVisibleMessages: read }));
    await wait(60_000);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('nothing is tried again for a conversation that was left', async () => {
    const read = vi.fn<(conversation: { id: string | number }) => 'dropped'>(() => 'dropped');
    const { rerender } = render(thread({ activeConversationId: 'chat-b', onReadVisibleMessages: read }));
    await wait();
    rerender(thread({ activeConversationId: 'chat-a', onReadVisibleMessages: read }));
    read.mockClear();
    await wait(60_000);
    expect(read).not.toHaveBeenCalled();
  });

  it('MAIR-1160 a thread that scrolls is still never read by its placement at opening', async () => {
    const read = vi.fn();
    const long = [...messages, ...['b3', 'b4', 'b5'].map((id) => message(id, 'chat-b'))];
    const { rerender } = render(thread({ messages: long, activeConversationId: 'chat-a', onReadVisibleMessages: read }));
    rerender(thread({ messages: long, activeConversationId: 'chat-b', onReadVisibleMessages: read }));
    await wait(60_000);
    expect(read).not.toHaveBeenCalled();
  });
});
