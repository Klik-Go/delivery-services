@smoke
Feature: Light and dark appearance
  Light is the default look. Anyone can switch to dark in Account → Appearance (staff from the
  app bar), and the choice is remembered on that device so every page opens in it, with no flash.

  Scenario: A first visit opens in light mode
    Given the platform is running
    When I open "/auth/sign-in" with no saved appearance
    Then the page is drawn in light mode

  Scenario Outline: A saved choice is drawn by the server
    Given the platform is running
    When I open "<path>" having chosen "<theme>" on this device
    Then the page is drawn in <theme> mode

    Examples:
      | path          | theme |
      | /auth/sign-in | dark  |
      | /auth/staff   | dark  |
      | /             | dark  |
      | /             | light |

  Scenario: An unknown saved value falls back to light
    Given the platform is running
    When I open "/" having chosen "sepia" on this device
    Then the page is drawn in light mode
