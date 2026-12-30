update public.season1_total_points
set points = case id
  when 'roshini' then 10
  when 'manju-sri' then 93
  when 'priyanka' then 78
  when 'prakalya' then 51
  when 'dhavanithi' then 30
  when 'gokulavarshini' then 3
  when 'keerthi' then 8
end,
name = case id
  when 'gokulavarshini' then 'Gokula Varshini'
  else name
end
where id in ('roshini', 'manju-sri', 'priyanka', 'prakalya', 'dhavanithi', 'gokulavarshini', 'keerthi');
