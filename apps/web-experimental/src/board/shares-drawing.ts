import {
  button,
  column,
  drawing,
  field,
  row,
  screen,
  text,
  title,
} from "@fitzzero/quickdraw-ui/draw";

export default drawing({
  Share: screen.wide(390).high(844)({
    Head: row.high(56)({
      Heading: title("Share").rest,
      Close: button("Close"),
    }),
    About: text("Only these people can open this board. Others who have its address can knock."),
    New: row({
      Name: field("Name").rest,
      Add: button("Add"),
    }),
    Wrong: text("Nobody here is called that.").example.onlyIn("wrong"),
    List: column.rest.scrolls.states({
      there: {
        Person: row.many({
          Called: text("Ada").example.rest,
          Is: text("Owner").example.onlyIn("fixed"),
          May: button("Can draw").example.onlyIn("guest"),
          Off: button.row.wide(44).onlyIn("guest")({
            Cross: text("×").at("middle"),
          }),
        }),
      },
      connecting: {
        Wait: text("Connecting…").at("middle"),
      },
    }),
    Copy: button("Copy the address").example,
  }),
});
