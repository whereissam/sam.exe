'use client';
/* oxlint-disable jsx-a11y/no-noninteractive-element-interactions -- The nav catches bubbled keys from its links and summary to keep room-level movement shortcuts from firing. */
import { useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft, ArrowUpRight, Signpost } from 'lucide-react';
import {
  connectedRooms,
  otherRooms,
  roomForPath,
  roomParent,
  type LinkedRoom,
} from './room-links';
import './room-navigation.css';

function RoomCompass({
  current,
  pathname,
}: {
  current: LinkedRoom;
  pathname: string;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const parent = roomParent(pathname);
  const connections = connectedRooms(current);
  return (
    <nav
      className={`room-compass ${current==='elsewhere'?'room-compass-scene-first':''}`}
      aria-label="Travel between rooms"
      onKeyDown={(event) => {
        // Keyboard navigation here must not also move a character in the room.
        event.stopPropagation();
        if (event.key === 'Escape' && menu.current?.open) {
          menu.current.open = false;
          menu.current.querySelector('summary')?.focus();
        }
      }}
    >
      <Link href={parent.href} prefetch={false} className="room-compass-back">
        <ArrowLeft size={14} aria-hidden="true" />
        {parent.label}
      </Link>
      <details ref={menu}>
        <summary>
          <Signpost size={16} aria-hidden="true" />
          <span>Explore</span>
        </summary>
        <div className="room-compass-destinations">
          <span className="room-compass-caption">Paths from here</span>
          {parent.href !== '/' && (
            <Link href="/" prefetch={false}>
              ISLAND <ArrowUpRight size={13} aria-hidden="true" />
            </Link>
          )}
          {connections.map(({ destination, via, action }) => (
            <Link
              key={destination.id}
              href={destination.href}
              prefetch={false}
              className="room-route"
            >
              <span>
                <small>{via}</small>
                <strong>{destination.label}</strong>
                <em>{action}</em>
              </span>
              <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
          ))}
          <details className="room-all-places">
            <summary>All places</summary>
            {otherRooms(current).map((room) => (
              <Link key={room.id} href={room.href} prefetch={false}>
                {room.label}
                <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            ))}
          </details>
        </div>
      </details>
    </nav>
  );
}
export default function RoomNavigation() {
  const pathname = usePathname();
  const current = roomForPath(pathname);
  return current ? (
    <RoomCompass key={pathname} current={current.id} pathname={pathname} />
  ) : null;
}
