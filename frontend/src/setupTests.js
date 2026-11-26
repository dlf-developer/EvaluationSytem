// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';

// Universal mock for lucide-react in Jest (avoids ESM import issues in CRA runner)
jest.mock('lucide-react', () => {
  const React = require('react');
  return new Proxy(
    {},
    {
      get: (_target, prop) => (props) =>
        React.createElement('span', { 'data-icon': String(prop), ...props }),
    }
  );
});
