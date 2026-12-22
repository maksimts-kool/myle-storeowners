import { NavLink } from "react-router-dom";
import { Icon } from "./icons";

/** People and what they may do are one subject on two pages. */
export function PeopleTabs() {
  return (
    <nav className="tabs" aria-label="People and permissions">
      <NavLink to="/admin/people" end><Icon name="people" />People</NavLink>
      <NavLink to="/admin/people/permissions"><Icon name="permissions" />Permissions</NavLink>
    </nav>
  );
}
