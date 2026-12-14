import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const template = readFileSync(
  join(__dirname, 'rollapolla-welcome.component.html'),
  'utf8'
);

describe('RollapollaWelcomeComponent template', () => {
  it('shows its ad right below "Hottest polls", after the create-poll form', () => {
    const form = template.indexOf('<rap-create-poll');
    const hotPolls = template.indexOf('<rap-hot-polls');
    const sectionEnd = template.indexOf('</section>', hotPolls);
    const slot = template.indexOf('<rap-ad-slot placement="home" />');
    const nextSection = template.indexOf('<section', sectionEnd);

    expect(form).toBeGreaterThan(-1);
    expect(slot).toBeGreaterThan(sectionEnd);
    expect(slot).toBeLessThan(nextSection);
    expect(template.match(/<rap-ad-slot\b/g)).toHaveLength(1);
  });
});
