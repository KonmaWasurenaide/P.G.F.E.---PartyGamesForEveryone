interface SettingSchemaBase {
  id: string;
  label: string;
  description?: string;
  required?: boolean;
}

export interface NumberSettingSchema extends SettingSchemaBase {
  type: 'number';
  min?: number;
  max?: number;
  step?: number;
  default?: number;
}

export interface BooleanSettingSchema extends SettingSchemaBase {
  type: 'boolean';
  default?: boolean;
}

export interface SelectSettingSchema extends SettingSchemaBase {
  type: 'select';
  options: ReadonlyArray<{
    label: string;
    value: string;
  }>;
  default?: string;
}

export type SettingSchema =
  | NumberSettingSchema
  | BooleanSettingSchema
  | SelectSettingSchema;

export type GameSettings = Readonly<Record<string, string | number | boolean>>;
