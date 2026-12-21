import { t } from "i18next";
import React from "react";

import { MAX_TAGS } from "../../constants";

const TagsDiv = (props: { tags: string[]; showTags: boolean }) => {
  const [expanded, setExpanded] = React.useState(false);

  // Map of english names for tags so that the css can identify them for colouring
  const englishTagMap = {
    [t("grid.externalJS")]: "external JS",
    [t("grid.archived")]: "archived",
    [t("grid.dark")]: "dark",
    [t("grid.light")]: "light"
  };

  const generateTags = (tags: string[]) => {
    return tags.map((tag) =>
      React.createElement(
        "li",
        {
          className: "marketplace-card__tag",
          draggable: false,
          "data-tag": englishTagMap[tag] || tag
        },
        tag
      )
    );
  };
  // Render tags if enabled. Always render external JS and archived tags
  const visibleTags = (props.tags ?? []).filter((tag) => props.showTags || tag === t("grid.externalJS") || tag === t("grid.archived"));
  // Stop duplicate tags from appearing, also across the "..." split
  const uniqueTags = visibleTags.filter((item, pos, arr) => arr.indexOf(item) === pos);
  // Sort tags so that externalJS and archived tags come first
  let baseTags = uniqueTags.sort((a) => (a === t("grid.externalJS") || a === t("grid.archived") ? -1 : 1));
  let extraTags: string[] = [];
  // If there are more than one extra tags, slice them and add an expand button
  if (baseTags.length - MAX_TAGS > 1) {
    extraTags = baseTags.slice(MAX_TAGS);
    baseTags = baseTags.slice(0, MAX_TAGS);
  }

  // Render the tags list and add expand button if there are more tags
  return (
    <div className="marketplace-card__tags-container">
      <ul className="marketplace-card__tags">
        {generateTags(baseTags)}
        {extraTags.length && expanded ? generateTags(extraTags) : null}
      </ul>
      {extraTags.length && !expanded ? (
        <button
          className="marketplace-card__tags-more-btn"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded(true);
          }}
        >
          ...
        </button>
      ) : null}
    </div>
  );
};

export default TagsDiv;
