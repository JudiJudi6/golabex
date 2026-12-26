import { isIPv6 } from 'node:net';

const IPV6_GROUPS = 8;
const NETWORK_GROUPS = 4;

const groupsOf = (part: string | undefined): string[] => (part === undefined || part === '' ? [] : part.split(':'));

export function clientKey(ip: string | null | undefined): string {
  if (ip === null || ip === undefined || ip === '') {
    return 'unknown';
  }
  if (!isIPv6(ip) || ip.includes('.')) {
    return ip;
  }
  const [head, tail] = ip.split('::');
  const [left, right] = [groupsOf(head), groupsOf(tail)];
  const zeros = Array<string>(IPV6_GROUPS - left.length - right.length).fill('0');
  const network = [...left, ...zeros, ...right].slice(0, NETWORK_GROUPS);
  return `${network.map((group) => Number.parseInt(group, 16).toString(16)).join(':')}::/64`;
}
