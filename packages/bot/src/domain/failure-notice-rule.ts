/**
 * Whether the admin chat is told of a failed scheduled run, by how many have failed one after another with it (task 6.16): the first, the
 * third and then every sixth, so that runs failing one after another do not flood the chat.
 */
export function isFailureTold(inARow: number): boolean {
  return inARow === 1 || inARow === 3 || inARow % 6 === 0
}
