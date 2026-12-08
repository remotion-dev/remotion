"use client";

import React, { useState } from "react";
import { Input } from "./ui/input";

export const InlineInput: React.FC<{
  readonly placeholder: string;
  readonly initialValue?: string;
  readonly indent?: number;
  readonly onSubmit: (value: string) => void;
  readonly onCancel: () => void;
}> = ({ placeholder, initialValue = "", indent = 0, onSubmit, onCancel }) => {
  const [value, setValue] = useState(initialValue);

  return (
    <form
      className="py-1 pr-2"
      style={{ paddingLeft: 8 + indent }}
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim()) {
          onSubmit(value.trim());
        } else {
          onCancel();
        }
      }}
    >
      <Input
        autoFocus
        value={value}
        placeholder={placeholder}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => (value.trim() ? onSubmit(value.trim()) : onCancel())}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
      />
    </form>
  );
};
