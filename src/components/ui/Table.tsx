import React from 'react';

export const Table: React.FC<React.TableHTMLAttributes<HTMLTableElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <div className="w-full overflow-x-auto rounded-[10px] border border-[#e6e6e2] bg-white">
    <table className={`w-full border-collapse text-left text-[13px] ${className}`} {...rest}>
      {children}
    </table>
  </div>
);

export const TableHead: React.FC<React.HTMLAttributes<HTMLTableSectionElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <thead
    className={`border-b border-[#e6e6e2] bg-[#fafafa] text-[12px] font-medium text-[#6e737d] ${className}`}
    {...rest}
  >
    {children}
  </thead>
);

export const TableBody: React.FC<React.HTMLAttributes<HTMLTableSectionElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <tbody className={`divide-y divide-[#efefe9] ${className}`} {...rest}>
    {children}
  </tbody>
);

export const TableRow: React.FC<
  React.HTMLAttributes<HTMLTableRowElement> & { selected?: boolean }
> = ({ selected = false, className = '', children, ...rest }) => (
  <tr
    className={`transition-colors duration-100 ${
      selected ? 'bg-[#fdf1ee]' : 'hover:bg-[#fafafa]'
    } ${className}`}
    {...rest}
  >
    {children}
  </tr>
);

export const TableHeaderCell: React.FC<React.ThHTMLAttributes<HTMLTableCellElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <th className={`px-3.5 py-2.5 font-medium whitespace-nowrap ${className}`} {...rest}>
    {children}
  </th>
);

export const TableCell: React.FC<React.TdHTMLAttributes<HTMLTableCellElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <td className={`px-3.5 py-3 align-middle ${className}`} {...rest}>
    {children}
  </td>
);
