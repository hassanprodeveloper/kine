// Fixture `home-a-history`: reference/home-a-history.html (1440x1480).
import { HOME_A_HISTORY, HOME_A_PROMPT, HOME_A_TOTAL } from './home-a-data';
import { HomeAFixture } from './HomeAFixture';

export default function HomeAHistory() {
  return <HomeAFixture history={HOME_A_HISTORY} prompt={HOME_A_PROMPT} total={HOME_A_TOTAL} />;
}
