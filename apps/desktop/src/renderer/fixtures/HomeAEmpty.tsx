// Fixture `home-a-empty`: reference/home-a-empty.html (1440x900). No history, empty prompt; same references strip.
import { HomeAFixture } from './HomeAFixture';

export default function HomeAEmpty() {
  return <HomeAFixture history={[]} prompt="" />;
}
