type OfflineNoticeProps = { online: boolean; pendingCount: number };

export function OfflineNotice({ online, pendingCount }: Readonly<OfflineNoticeProps>) {
  const waiting = `${pendingCount} ${pendingCount === 1 ? "Review waits" : "Reviews wait"} to be sent.`;
  if (!online) {
    return (
      <p className="review-offline" role="status">
        You are offline. You can grade the Cards on this device. {pendingCount > 0 && waiting}
      </p>
    );
  }
  if (pendingCount > 0) {
    return (
      <p className="review-offline" role="status">
        Sending Reviews. {waiting}
      </p>
    );
  }
  return null;
}
