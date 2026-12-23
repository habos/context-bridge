const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Body of the delete dialog (Figma 4.4a), with the user's own counts. */
export function deleteDialogBody(sentCount: number, toolCount: number): string {
  return (
    `This permanently deletes your account, the ${count(sentCount, 'share', 'shares')} you sent ` +
    `(recipients lose access straight away) and your ` +
    `${count(toolCount, 'connected tool', 'connected tools')}. ` +
    'Download your data first if you want a copy.'
  );
}
