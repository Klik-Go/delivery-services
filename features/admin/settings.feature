@auth @ops
Feature: Admins change platform settings and staff access
  Feature flags such as dispatch timings are edited in the console and checked before saving;
  staff roles can be revoked (docs/BUSINESS.md §9.2.4).

  Background:
    Given an admin is signed in

  Scenario: Change the dispatch offer time
    When the admin sets the dispatch offer time to 45 seconds
    Then the dispatch settings give riders 45 seconds to answer
    And the audit log records "feature_flag.update" by the admin

  Scenario: Impossible settings are refused
    When the admin sets the dispatch offer time to 2 seconds
    Then the request is refused with code "VALIDATION_FAILED"

  Scenario: Change the delivery time target (Phase 14.6)
    When the admin sets the delivery time target to 40 minutes
    Then the order console measures orders against 40 minutes
    And the audit log records "feature_flag.update" by the admin

  Scenario: Unpaid online orders wait as long as the admin says (Phase 14.6)
    When the admin sets unpaid online orders to cancel after 20 minutes
    Then unpaid online orders are cancelled after 20 minutes

  Scenario: Unpaid online orders can't outlast the payment page (Phase 14.6)
    When the admin sets unpaid online orders to cancel after 30 minutes
    Then the request is refused with code "VALIDATION_FAILED"

  Scenario Outline: Each business setting is saved and audited (Phase 14.6)
    When the admin sets the "<group>" setting "<field>" to <value>
    Then the "<group>" setting "<field>" is saved as <value>
    And the audit log records "feature_flag.update" by the admin

    Examples:
      | group          | field                  | value |
      | merchant_sla   | cancel_after_s         | 240   |
      | dispatch       | rider_base_centavos    | 4000  |
      | rider_coaching | min_rating             | 4     |
      | stores         | default_commission_bps | 1800  |
      | stores         | strike_alert_count     | 5     |
      | pabili         | service_fee_centavos   | 5000  |

  Scenario: Revoke a coordinator's access
    Given a coordinator of "San Marcelino, Zambales" is signed in
    When the admin revokes their "coordinator" role for "San Marcelino, Zambales"
    Then the coordinator can no longer open the order board
    And the audit log records "role.revoke" by the admin
